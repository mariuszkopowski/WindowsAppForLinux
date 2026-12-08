// app/browser/preload.js runs on load against renderer globals, so each test
// builds a fake renderer (navigator, location, localStorage) on globalThis,
// loads the preload in isolation, then restores the globals.

const NAMES = ['Navigator', 'navigator', 'location', 'localStorage'];
let saved;

beforeEach(() => {
  saved = Object.fromEntries(NAMES.map(n => [n, Object.getOwnPropertyDescriptor(globalThis, n)]));
});

afterEach(() => {
  for (const n of NAMES) {
    if (saved[n]) Object.defineProperty(globalThis, n, saved[n]);
    else delete globalThis[n];
  }
});

function setGlobal(name, value) {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36 Edg/156.0.0.0';

function loadPreload({ url = 'https://windows.cloud.microsoft/#/devices' } = {}) {
  class Navigator {}
  Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'Linux x86_64', configurable: true });
  const navigator = new Navigator();
  Object.defineProperty(navigator, 'userAgent', { value: UA, configurable: true });
  Object.defineProperty(navigator, 'userAgentData', {
    value: {
      brands: [{ brand: 'Chromium', version: '156' }],
      platform: 'Linux',
      getHighEntropyValues: async () => ({ platform: 'Linux', architecture: 'arm', model: 'x' }),
    },
    configurable: true,
  });
  const { hostname, protocol } = new URL(url);
  const store = new Map();
  setGlobal('Navigator', Navigator);
  setGlobal('navigator', navigator);
  setGlobal('location', { hostname, protocol });
  setGlobal('localStorage', { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) });
  jest.isolateModules(() => require('../../app/browser/preload'));
  return { navigator };
}

describe('platform and userAgentData spoof', () => {
  it('reports Win32 / Windows with Edge brands from the UA', () => {
    const { navigator } = loadPreload();
    expect(navigator.platform).toBe('Win32');
    expect(navigator.userAgentData.platform).toBe('Windows');
    expect(navigator.userAgentData.mobile).toBe(false);
    expect(navigator.userAgentData.brands.map(b => b.brand)).toEqual(['Microsoft Edge', 'Chromium', 'Not_A Brand']);
  });

  it('overrides high-entropy values that would reveal Linux, low-entropy ones included', async () => {
    const { navigator } = loadPreload();
    const v = await navigator.userAgentData.getHighEntropyValues(['architecture', 'bitness', 'platformVersion', 'fullVersionList', 'uaFullVersion', 'model']);
    expect(v).toMatchObject({
      platform: 'Windows',
      mobile: false,
      architecture: 'x86',
      bitness: '64',
      platformVersion: '15.0.0',
      model: '',
      uaFullVersion: '156.0.0.0',
    });
    expect(v.brands.map(b => b.brand)).toEqual(['Microsoft Edge', 'Chromium', 'Not_A Brand']);
    expect(v.fullVersionList[0]).toEqual({ brand: 'Microsoft Edge', version: '156.0.0.0' });
  });
});
