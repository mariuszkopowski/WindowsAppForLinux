const fs = require('fs');
const { app } = require('electron');
const config = require('./config');
const { buildSwitches, buildGpuSwitches } = require('./chromiumFlags');
const { listRenderNodes, resolveRenderNode, chooseGpuProfile } = require('./gpuProfile');

const isWayland = !!process.env.WAYLAND_DISPLAY;
const isFlatpak = !!process.env.FLATPAK_ID;
const gpuEnabled = !isFlatpak || !!process.env.WINDOWS_APP_ENABLE_GPU;
let isNvidia = false;

const renderNode = resolveRenderNode(config.gpuRenderNode);
if (config.gpuRenderNode && !renderNode) {
  console.warn(`[gpu] ignoring gpuRenderNode=${config.gpuRenderNode}: not a /dev/dri/renderD* node`);
}
if (renderNode && gpuEnabled) app.commandLine.appendSwitch('render-node-override', renderNode);

if (isFlatpak) {
  // Flatpak: Wayland only. GPU disabled by default due to sandbox GPU driver
  // compatibility issues. Set WINDOWS_APP_ENABLE_GPU=1 to opt-in.
  if (!gpuEnabled) {
    app.disableHardwareAcceleration();
    // Software WebGL (SwiftShader) required when hardware GPU is disabled
    app.commandLine.appendSwitch('enable-unsafe-swiftshader');
  }
  // Wayland platform flags are set by the electron-wrapper script (useWaylandFlags: true)
  console.info(`[gpu] flatpak, hardware acceleration ${gpuEnabled ? 'on' : 'off'}`);
} else {
  // Native: the NVIDIA workaround only when Chromium actually renders on the
  // NVIDIA GPU, not merely because the driver is loaded (hybrid laptops).
  const { profile, reason } = chooseGpuProfile({
    mode: config.gpuProfile,
    nodes: listRenderNodes(),
    renderNode,
    realpath: fs.realpathSync,
    env: process.env,
    nvidiaDriverLoaded: fs.existsSync('/proc/driver/nvidia/version'),
  });
  isNvidia = profile === 'nvidia';
  console.info(`[gpu] profile: ${profile} (${reason}), render node: ${renderNode || 'default'}`);

  buildGpuSwitches(isNvidia).forEach(sw => app.commandLine.appendSwitch(sw));

  // NVIDIA proprietary + native Wayland = EGL_BAD_MATCH GPU crashes — use XWayland.
  // Everywhere else Electron picks native Wayland by itself, and leaving
  // ozone-platform unset lets users force X11 on the command line.
  if (isWayland && isNvidia) {
    // appendSwitch is too late for the ozone platform (Chromium picks it
    // before main runs, so the GPU process ends up on X11 while the browser
    // stays on Wayland and no window is created). Re-exec once with the
    // flag on the real command line.
    if (!process.argv.some(a => a.startsWith('--ozone-platform'))) {
      app.relaunch({ args: [...process.argv.slice(1), '--ozone-platform=x11'] });
      app.exit(0);
    }
    app.commandLine.appendSwitch('ozone-platform', 'x11');
  }
}

// Feature switches for every packaging (Flatpak included), each appended once
// and merged with any --enable-features / --enable-blink-features already on
// the command line: a second appendSwitch() of the same name would replace it.
const existingSwitches = Object.fromEntries(['enable-features', 'enable-blink-features']
  .map(name => [name, app.commandLine.getSwitchValue(name)]));
for (const [name, value] of buildSwitches({ existing: existingSwitches, hwVideoDecode: gpuEnabled && !isNvidia })) {
  app.commandLine.appendSwitch(name, value);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

app.whenReady().then(async () => {
  const { load } = require('./i18n');
  const { applyMenu } = require('./menus/appMenu');
  const { createMainWindow } = require('./mainAppWindow');
  load();
  applyMenu();
  await createMainWindow();

  // Packaging smoke test (`--smoke-test`, used in CI after install): proves
  // the package installs and Electron boots — window, session, preload,
  // tray/menu/i18n all initialize without crashing — without depending on
  // network access or reaching the real windows.cloud.microsoft portal.
  if (config.smokeTest) {
    app.exit(0);
  }
}).catch(err => {
  console.error('Startup failed:', err);
  app.exit(1);
});

app.on('second-instance', () => {
  const { getMainWindow } = require('./mainAppWindow');
  const win = getMainWindow();
  if (win) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
});

app.on('before-quit', () => {
  const { getMainWindow, getAvdWindows } = require('./mainAppWindow');
  const win = getMainWindow();
  if (win) win.forceClose = true;
  for (const avdWin of getAvdWindows()) {
    avdWin.destroy();
  }
});

app.on('window-all-closed', () => {
  app.quit();
});
