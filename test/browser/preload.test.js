// app/browser/preload.js runs on load against renderer globals, so each test
// builds a fake renderer (navigator, location, localStorage, Geolocation) on
// globalThis, loads the preload in isolation, then restores the globals.

const NAMES = ['Navigator', 'navigator', 'location', 'localStorage', 'Geolocation'];
let saved;

beforeEach(() => {
  saved = Object.fromEntries(NAMES.map(n => [n, Object.getOwnPropertyDescriptor(globalThis, n)]));
});

afterEach(() => {
  for (const n of NAMES) {
    if (saved[n]) Object.defineProperty(globalThis, n, saved[n]);
    else delete globalThis[n];
  }
  jest.useRealTimers();
});

function setGlobal(name, value) {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

// Loads the preload in a fake renderer at `url`. Returns the fakes.
function loadPreload({ url = 'https://windows.cloud.microsoft/#/devices', invoke = jest.fn() } = {}) {
  class Navigator {}
  const navigator = new Navigator();
  Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 Chrome/156.0.0.0 Edg/156.0.0.0', configurable: true });
  const nativeGet = () => 'native';
  class Geolocation {}
  Geolocation.prototype.getCurrentPosition = nativeGet;

  const { hostname, protocol } = new URL(url);
  const store = new Map();
  setGlobal('Navigator', Navigator);
  setGlobal('navigator', navigator);
  setGlobal('location', { hostname, protocol });
  setGlobal('localStorage', { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) });
  setGlobal('Geolocation', Geolocation);

  jest.isolateModules(() => {
    jest.doMock('electron', () => ({ ipcRenderer: { invoke } }));
    require('../../app/browser/preload');
  });
  return { Geolocation, nativeGet, invoke };
}

const FIX = { coords: { latitude: 51.5, longitude: -0.1, accuracy: 25000 }, timestamp: 1000 };
const flush = () => new Promise(r => setImmediate(r));

describe('geolocation bridge', () => {
  it('answers getCurrentPosition over IPC', async () => {
    const invoke = jest.fn().mockResolvedValue(FIX);
    const { Geolocation } = loadPreload({ invoke });
    const success = jest.fn();
    Geolocation.prototype.getCurrentPosition(success, jest.fn());
    await flush();
    expect(invoke).toHaveBeenCalledWith('geolocation:get');
    const pos = success.mock.calls[0][0];
    expect(pos.coords.latitude).toBe(51.5);
    expect(pos.toJSON()).toEqual({ coords: FIX.coords, timestamp: 1000 });
  });

  it('reports POSITION_UNAVAILABLE (2) when the lookup fails or is refused', async () => {
    const invoke = jest.fn().mockRejectedValue(new Error('GeoClue returned no location'));
    const { Geolocation } = loadPreload({ invoke });
    const error = jest.fn();
    Geolocation.prototype.getCurrentPosition(jest.fn(), error);
    await flush();
    expect(error.mock.calls[0][0]).toMatchObject({ code: 2, POSITION_UNAVAILABLE: 2 });
  });

  it('reports TIMEOUT (3) when options.timeout expires first', async () => {
    jest.useFakeTimers();
    const invoke = jest.fn(() => new Promise(() => {}));
    const { Geolocation } = loadPreload({ invoke });
    const error = jest.fn();
    Geolocation.prototype.getCurrentPosition(jest.fn(), error, { timeout: 50 });
    await jest.advanceTimersByTimeAsync(50);
    expect(error.mock.calls[0][0]).toMatchObject({ code: 3 });
  });

  it('watchPosition polls every 60 s until clearWatch', async () => {
    jest.useFakeTimers();
    const invoke = jest.fn().mockResolvedValue(FIX);
    const { Geolocation } = loadPreload({ invoke });
    const success = jest.fn();
    const id = Geolocation.prototype.watchPosition(success);
    await jest.advanceTimersByTimeAsync(60000);
    expect(invoke).toHaveBeenCalledTimes(2);
    Geolocation.prototype.clearWatch(id);
    await jest.advanceTimersByTimeAsync(120000);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(success).toHaveBeenCalledTimes(2);
  });

  it('leaves non-https pages alone', () => {
    const { Geolocation, nativeGet, invoke } = loadPreload({ url: 'http://example.com/' });
    expect(Geolocation.prototype.getCurrentPosition).toBe(nativeGet);
    expect(invoke).not.toHaveBeenCalled();
  });
});
