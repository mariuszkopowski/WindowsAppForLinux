// Runs in renderer context (contextIsolation: false) before page scripts

const { parseUaVersions } = require('../mainAppWindow/helpers');

function skipFirstRunExperience() {
  try {
    if (!location.hostname.includes('windows.cloud.microsoft')) return;

    // redux-persist serializes Redux state values as JSON strings within the object.
    // "false" here is a string (Redux state value), not a boolean.
    const PERSIST_META = JSON.stringify({ version: -1, rehydrated: true });

    const patch = (key, updates) => {
      const existing = JSON.parse(localStorage.getItem(key) || 'null') || {};
      localStorage.setItem(key, JSON.stringify({
        ...existing,
        ...updates,
        _persist: existing._persist || PERSIST_META,
      }));
    };

    patch('persist:up_home', {
      shouldRunFRE: 'false',
      showQuickTourNextTime: 'false',
      shouldRunFREWithUserSettings: 'false',
    });
    patch('persist:up_apex', { apexFirstRunCompleted: 'true' });
    patch('persist:up_header_bubble', { helpBubbleShownForAvdWebAuto: 'true' });
    patch('persist:nativeClient', {
      firstRun: 'false',
      cardTeachingPopoverDismissed: 'true',
    });
  } catch { /* non-fatal */ }
}

// ---------------------------------------------------------------------------

// Derived from the actual (possibly user-configured) UA string rather than a
// hardcoded version, so a UA changed via Settings doesn't drift out of sync
// with the Client Hints this preload reports.
const { edge: EDGE_VERSION, chrome: CHROME_VERSION } = parseUaVersions(navigator.userAgent);
const BRANDS = [
  { brand: 'Microsoft Edge', version: EDGE_VERSION },
  { brand: 'Chromium', version: CHROME_VERSION },
  { brand: 'Not_A Brand', version: '99' },
];

function spoofPlatform() {
  try {
    Object.defineProperty(Navigator.prototype, 'platform', {
      get: () => 'Win32',
      configurable: true,
    });
  } catch {
    try {
      Object.defineProperty(navigator, 'platform', {
        get: () => 'Win32',
        configurable: true,
      });
    } catch { /* non-fatal */ }
  }
}

function spoofUserAgentData() {
  try {
    const original = navigator.userAgentData;
    if (!original) return;

    // Build spoofed NavigatorUAData-compatible object
    const spoofed = {
      brands: BRANDS,
      mobile: false,
      platform: 'Windows',
      getHighEntropyValues: async (hints) => {
        let base = {};
        try { base = await original.getHighEntropyValues(hints); } catch { /* ok */ }
        return {
          ...base,
          ...(hints.includes('platform') && { platform: 'Windows' }),
          ...(hints.includes('platformVersion') && { platformVersion: '15.0.0' }),
          ...(hints.includes('architecture') && { architecture: 'x86' }),
          ...(hints.includes('bitness') && { bitness: '64' }),
          ...(hints.includes('wow64') && { wow64: false }),
          ...(hints.includes('uaFullVersion') && { uaFullVersion: `${EDGE_VERSION}.0.0.0` }),
          ...(hints.includes('fullVersionList') && {
            fullVersionList: [
              { brand: 'Microsoft Edge', version: `${EDGE_VERSION}.0.0.0` },
              { brand: 'Chromium', version: `${CHROME_VERSION}.0.0.0` },
              { brand: 'Not_A Brand', version: '99.0.0.0' },
            ],
          }),
        };
      },
      toJSON: () => ({ brands: BRANDS, mobile: false, platform: 'Windows' }),
    };

    // Try instance first — takes priority over prototype without needing reconfigurability
    const targets = [navigator, Navigator.prototype];
    for (const target of targets) {
      try {
        Object.defineProperty(target, 'userAgentData', {
          get: () => spoofed,
          configurable: true,
          enumerable: true,
        });
        break;
      } catch { /* try next */ }
    }
  } catch { /* non-fatal */ }
}

// ---------------------------------------------------------------------------
// navigator.geolocation -> GeoClue in the main process (geolocation:get).
// Chromium's own Linux provider can't work in Electron (it needs a Google API
// key). The methods are replaced on the prototype so
// `navigator.geolocation instanceof Geolocation` still holds. The main process
// answers only the Windows App origins; other pages get POSITION_UNAVAILABLE,
// as they did from Chromium's provider.

function bridgeGeolocation() {
  try {
    if (typeof Geolocation === 'undefined') return;
    if (location.protocol !== 'https:') return;
    const { ipcRenderer } = require('electron');
    const CODES = { PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
    const makeError = (code, message) => ({ code, message, ...CODES });
    const withToJSON = (p) => ({
      coords: { ...p.coords, toJSON: () => ({ ...p.coords }) },
      timestamp: p.timestamp,
      toJSON: () => ({ coords: { ...p.coords }, timestamp: p.timestamp }),
    });

    function lookup(options) {
      const request = ipcRenderer.invoke('geolocation:get');
      const timeout = options && Number.isFinite(options.timeout) ? options.timeout : null;
      if (timeout === null) return request;
      return Promise.race([
        request,
        new Promise((_, reject) => setTimeout(() => reject(makeError(CODES.TIMEOUT, 'Timeout expired')), timeout)),
      ]);
    }

    function deliver(success, error, options) {
      lookup(options).then(
        p => success && success(withToJSON(p)),
        e => error && error(e && e.code ? e : makeError(CODES.POSITION_UNAVAILABLE, 'Position unavailable')),
      );
    }

    const watches = new Map();
    let nextId = 1;
    Geolocation.prototype.getCurrentPosition = function (success, error, options) {
      deliver(success, error, options);
    };
    Geolocation.prototype.watchPosition = function (success, error, options) {
      const id = nextId++;
      deliver(success, error, options);
      watches.set(id, setInterval(() => deliver(success, error, options), 60000));
      return id;
    };
    Geolocation.prototype.clearWatch = function (id) {
      clearInterval(watches.get(id));
      watches.delete(id);
    };
  } catch { /* non-fatal */ }
}

// ---------------------------------------------------------------------------
// Must run after the declarations above — spoofUserAgentData() reads BRANDS.

spoofPlatform();
spoofUserAgentData();
bridgeGeolocation();
skipFirstRunExperience();
