// RDP WebAssembly codec needs SharedArrayBuffer (cross-origin isolation).
const BASE_FEATURES = ['SharedArrayBuffer', 'CrossOriginOpenerPolicy'];

// VA-API video decode on Linux (Chromium 156 names; the old VaapiVideoDecoder
// no longer gates it). Needs GPU compositing, so not with the NVIDIA
// software-compositing workaround or with hardware acceleration off. H.264 on
// AMD/Intel also needs a Mesa build with the H.264 VA-API profile (on Fedora:
// mesa-va-drivers-freeworld from RPM Fusion).
const HW_VIDEO_DECODE_FEATURES = [
  'AcceleratedVideoDecodeLinuxGL',
  'AcceleratedVideoDecodeLinuxZeroCopyGL',
];

const BLINK_FEATURES = ['SharedArrayBuffer'];

function buildFeatureFlags({ hwVideoDecode }) {
  return [...BASE_FEATURES, ...(hwVideoDecode ? HW_VIDEO_DECODE_FEATURES : [])];
}

// Chromium keeps one value per switch, so a second appendSwitch() of the same
// name replaces the first. Merge with what is already there (e.g. a CLI
// --enable-features) instead, de-duplicated, order preserved.
function mergeList(existing, ours) {
  const items = [...(existing ? existing.split(',') : []), ...ours]
    .map(s => s.trim())
    .filter(Boolean);
  return [...new Set(items)].join(',');
}

// `existing` maps switch name -> current value (from app.commandLine).
// Returns [name, value] pairs to append, each switch exactly once.
function buildSwitches({ existing = {}, hwVideoDecode = true } = {}) {
  return [
    ['enable-features', mergeList(existing['enable-features'], buildFeatureFlags({ hwVideoDecode }))],
    ['enable-blink-features', mergeList(existing['enable-blink-features'], BLINK_FEATURES)],
  ];
}

// Proprietary NVIDIA drivers crash Chromium's GPU process (SIGSEGV in ANGLE's
// EGL_CreateWindowSurface) when GPU compositing is on, leaving no window.
// Software compositing avoids it; other GPUs/drivers are left untouched.
function buildGpuSwitches(isNvidia) {
  return isNvidia ? ['disable-gpu-compositing'] : [];
}

module.exports = { buildFeatureFlags, mergeList, buildSwitches, buildGpuSwitches };
