// The spoofed Edge-on-Windows UA tracks the Chromium version Electron actually
// ships, so the claimed browser is never older than the engine (an "outdated
// browser" Conditional Access rule, or feature probing, would notice). Edge's
// major version follows Chromium's.

const FALLBACK_MAJOR = '156'; // Electron 45 = Chromium 156; used outside Electron (Jest)

function engineMajor(versions = process.versions) {
  const major = String((versions && versions.chrome) || '').split('.')[0];
  return /^\d+$/.test(major) ? major : FALLBACK_MAJOR;
}

function edgeWindowsUserAgent(major = engineMajor()) {
  return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36 Edg/${major}.0.0.0`;
}

// A UA in exactly the built-in template but with an older major was written
// to config.json by the old Settings window (it saved the then-default
// Chrome/143 UA on every Save). It is not a real user choice, and it would pin
// the claimed browser below the engine, so loadConfig() drops it.
function isStaleBuiltinUserAgent(ua, major = engineMajor()) {
  const m = /^Mozilla\/5\.0 \(Windows NT 10\.0; Win64; x64\) AppleWebKit\/537\.36 \(KHTML, like Gecko\) Chrome\/(\d+)\.0\.0\.0 Safari\/537\.36 Edg\/(\d+)\.0\.0\.0$/.exec(String(ua));
  return Boolean(m) && m[1] === m[2] && Number(m[1]) < Number(major);
}

module.exports = { FALLBACK_MAJOR, engineMajor, edgeWindowsUserAgent, isStaleBuiltinUserAgent };
