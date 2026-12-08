// Location for the portal / AVD web client from GeoClue2 (the desktop
// location service) instead of Chromium's network provider, which needs a
// Google API key that Electron doesn't ship ("Failed to query location from
// network service"). preload.js routes navigator.geolocation here over IPC.
//
// GeoClue drops a client as soon as the D-Bus connection that created it
// closes, so the query runs as one short inline python3 + PyGObject process
// rather than a series of gdbus calls. Inline (-c) rather than a script file,
// so nothing needs unpacking from app.asar. No npm dependency.
//
// Needs python3, PyGObject and GeoClue2 on the host. Where they're missing
// (minimal installs, Flatpak/Snap sandboxes without a GeoClue permission) the
// lookup fails and the page gets POSITION_UNAVAILABLE, as it did before.

const { execFile } = require('child_process');

// Must match the installed .desktop file (package.json desktopName), or
// GeoClue's agent may refuse the client.
const DESKTOP_ID = 'io.github.mariuszkopowski.WindowsAppForLinux';
const QUERY_TIMEOUT_S = 15;

const PY_QUERY = `
import json, sys
import gi
gi.require_version('Gio', '2.0')
from gi.repository import Gio, GLib
bus = Gio.bus_get_sync(Gio.BusType.SYSTEM)
def call(path, iface, method, args=None, rtype=None):
    return bus.call_sync('org.freedesktop.GeoClue2', path, iface, method, args, rtype, 0, 20000, None)
P = 'org.freedesktop.DBus.Properties'
c = call('/org/freedesktop/GeoClue2/Manager', 'org.freedesktop.GeoClue2.Manager', 'CreateClient', None, GLib.VariantType('(o)')).unpack()[0]
call(c, P, 'Set', GLib.Variant('(ssv)', ('org.freedesktop.GeoClue2.Client', 'DesktopId', GLib.Variant('s', sys.argv[1]))))
call(c, P, 'Set', GLib.Variant('(ssv)', ('org.freedesktop.GeoClue2.Client', 'RequestedAccuracyLevel', GLib.Variant('u', 8))))
loop = GLib.MainLoop()
out = {}
def updated(conn, sender, path, iface, sig, params, *_):
    loc = params.unpack()[1]
    for k in ('Latitude', 'Longitude', 'Accuracy', 'Altitude', 'Speed', 'Heading', 'Timestamp'):
        out[k] = call(loc, P, 'Get', GLib.Variant('(ss)', ('org.freedesktop.GeoClue2.Location', k))).unpack()[0]
    loop.quit()
bus.signal_subscribe('org.freedesktop.GeoClue2', 'org.freedesktop.GeoClue2.Client', 'LocationUpdated', c, None, 0, updated)
call(c, 'org.freedesktop.GeoClue2.Client', 'Start')
GLib.timeout_add_seconds(int(sys.argv[2]), loop.quit)
loop.run()
try:
    call(c, 'org.freedesktop.GeoClue2.Client', 'Stop')
except Exception:
    pass
print(json.dumps(out))
`;

// GeoClue marks unknown values with sentinels: Altitude = -DBL_MAX,
// Speed/Heading = -1. Timestamp is (seconds, microseconds).
function toPosition(raw, now = Date.now()) {
  if (!raw || typeof raw.Latitude !== 'number' || typeof raw.Longitude !== 'number') {
    throw new Error('GeoClue returned no location');
  }
  const known = v => (typeof v === 'number' && Number.isFinite(v) && v > -1e300 && v >= 0 ? v : null);
  const ts = Array.isArray(raw.Timestamp) && raw.Timestamp.length === 2
    ? raw.Timestamp[0] * 1000 + Math.floor(raw.Timestamp[1] / 1000)
    : now;
  return {
    coords: {
      latitude: raw.Latitude,
      longitude: raw.Longitude,
      accuracy: typeof raw.Accuracy === 'number' && raw.Accuracy > 0 ? raw.Accuracy : 100000,
      altitude: typeof raw.Altitude === 'number' && raw.Altitude > -1e300 ? raw.Altitude : null,
      altitudeAccuracy: null,
      heading: known(raw.Heading),
      speed: known(raw.Speed),
    },
    timestamp: ts,
  };
}

function runPython() {
  return new Promise((resolve, reject) => {
    execFile('python3', ['-I', '-c', PY_QUERY, DESKTOP_ID, String(QUERY_TIMEOUT_S)],
      { timeout: (QUERY_TIMEOUT_S + 5) * 1000 },
      (err, stdout) => {
        if (err) return reject(err);
        try { resolve(JSON.parse(stdout.trim().split('\n').pop())); }
        catch (e) { reject(e); }
      });
  });
}

// Caches the last fix for `ttlMs` (desktops rarely move far in 10 minutes) and shares one in-flight
// query between concurrent callers. A failure (GeoClue off, no fix within the
// timeout) is cached too, for `failTtlMs`, so a page's watchPosition() doesn't
// start a ~20 s python lookup every minute while location is unavailable.
function createLocator({ query = runPython, now = Date.now, ttlMs = 10 * 60 * 1000, failTtlMs = 2 * 60 * 1000 } = {}) {
  let cached = null;
  let failed = null;
  let inFlight = null;
  return {
    async get() {
      if (cached && now() - cached.at < ttlMs) return cached.position;
      if (failed && now() - failed.at < failTtlMs) throw failed.error;
      if (!inFlight) {
        inFlight = query()
          .then(raw => {
            const position = toPosition(raw, now());
            cached = { at: now(), position };
            failed = null;
            return position;
          })
          .catch((error) => {
            failed = { at: now(), error };
            throw error;
          })
          .finally(() => { inFlight = null; });
      }
      return inFlight;
    },
  };
}

module.exports = { toPosition, createLocator, PY_QUERY };
