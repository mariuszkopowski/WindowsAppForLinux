// Runs in renderer context (contextIsolation: false) before page scripts

const UA = require('../mainAppWindow/helpers');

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
// Brands and platform values are the ones the Client Hints headers use
// (helpers.js), so JS and HTTP report the same browser.
const VERSIONS = UA.parseUaVersions(navigator.userAgent);
const BRANDS = UA.uaBrands(VERSIONS);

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
      platform: UA.UA_PLATFORM,
      getHighEntropyValues: async (hints) => {
        let base = {};
        try { base = await original.getHighEntropyValues(hints); } catch { /* ok */ }
        return {
          ...base,
          // Low-entropy values are always part of the result, as in Chromium.
          brands: BRANDS,
          mobile: false,
          platform: UA.UA_PLATFORM,
          ...(hints.includes('platformVersion') && { platformVersion: UA.UA_PLATFORM_VERSION }),
          ...(hints.includes('architecture') && { architecture: UA.UA_ARCHITECTURE }),
          ...(hints.includes('bitness') && { bitness: UA.UA_BITNESS }),
          ...(hints.includes('wow64') && { wow64: false }),
          ...(hints.includes('model') && { model: '' }),
          ...(hints.includes('uaFullVersion') && { uaFullVersion: `${VERSIONS.edge}.0.0.0` }),
          ...(hints.includes('fullVersionList') && { fullVersionList: UA.uaBrands(VERSIONS, { full: true }) }),
        };
      },
      toJSON: () => ({ brands: BRANDS, mobile: false, platform: UA.UA_PLATFORM }),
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
// Must run after the declarations above — spoofUserAgentData() reads BRANDS.

spoofPlatform();
spoofUserAgentData();
skipFirstRunExperience();
