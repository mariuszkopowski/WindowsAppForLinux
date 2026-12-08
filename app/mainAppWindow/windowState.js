const fs = require('fs');
const path = require('path');
const os = require('os');

const STATE_PATH = path.join(
  process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'),
  'windows-app-for-linux',
  'window-state.json'
);

// File format: { main: {x, y, width, height, isMaximized}, avd: {width, height, isMaximized} }.
// Older versions stored the main window's state at the top level.
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const size = v => (Number.isFinite(v) && v > 0 ? v : null);
const isLegacy = saved => isObject(saved) && !isObject(saved.main) && size(saved.width) != null;

function readKind(saved, kind) {
  if (kind === 'main' && isLegacy(saved)) return saved;
  return isObject(saved) && isObject(saved[kind]) ? saved[kind] : null;
}

function writeKind(saved, kind, state) {
  const base = {};
  for (const k of ['main', 'avd']) {
    const v = readKind(saved, k);
    if (v) base[k] = v;
  }
  return { ...base, [kind]: state };
}

// Fits a saved state to the current displays. With a position (main window)
// it must overlap some work area, otherwise defaults are used. Without one
// (session windows: on Wayland clients can't read or set their position, the
// compositor places them) only the size is restored, clamped to the largest
// work area.
function fitState(state, workAreas, defaults) {
  if (!isObject(state) || !workAreas.length) return defaults;
  const width = size(state.width);
  const height = size(state.height);
  if (state.x != null && state.y != null) {
    if (width == null || height == null) return defaults;
    const visible = workAreas.some(b =>
      state.x < b.x + b.width && state.x + width > b.x &&
      state.y < b.y + b.height && state.y + height > b.y);
    return visible ? { ...defaults, ...state } : defaults;
  }
  const maxW = Math.max(...workAreas.map(b => b.width));
  const maxH = Math.max(...workAreas.map(b => b.height));
  return {
    ...defaults,
    width: Math.min(width || defaults.width, maxW),
    height: Math.min(height || defaults.height, maxH),
    isMaximized: Boolean(state.isMaximized),
  };
}

const SESSION_MODES = ['remember', 'maximized', 'fullscreen'];

// How a new AVD session window opens (config `sessionWindow`):
// remember (default) = last size + maximized state; maximized; fullscreen.
function sessionStartup(mode, fitted) {
  const m = SESSION_MODES.includes(mode) ? mode : 'remember';
  return {
    width: fitted.width,
    height: fitted.height,
    maximize: m === 'maximized' || (m === 'remember' && Boolean(fitted.isMaximized)),
    fullscreen: m === 'fullscreen',
  };
}

function readFile() {
  try { return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')); }
  catch { return null; }
}

// Electron's screen is required here, not at module load, so the pure
// helpers above can be unit-tested without Electron.
function load(defaults, kind = 'main') {
  const { screen } = require('electron');
  return fitState(readKind(readFile(), kind), screen.getAllDisplays().map(d => d.workArea), defaults);
}

function save(win, kind = 'main') {
  if (win.isMinimized() || win.isFullScreen()) return;
  // Normal (un-maximized) bounds: getPosition()/getSize() of a maximized
  // window would store the maximized size, so un-maximizing after a restart
  // would restore to full-screen dimensions.
  const { x, y, width, height } = win.getNormalBounds();
  const isMaximized = win.isMaximized();
  const state = kind === 'main' ? { x, y, width, height, isMaximized } : { width, height, isMaximized };
  try {
    fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
    fs.writeFileSync(STATE_PATH, JSON.stringify(writeKind(readFile(), kind, state)));
  } catch { /* non-fatal */ }
}

module.exports = { load, save, readKind, writeKind, fitState, sessionStartup, SESSION_MODES };
