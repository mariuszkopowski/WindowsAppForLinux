const fs = require('fs');
const path = require('path');

// Chooses between the default GPU path and the NVIDIA workaround (XWayland +
// software compositing, see chromiumFlags.js). What matters is the GPU
// Chromium renders on, not whether the NVIDIA driver is loaded: on hybrid
// AMD/Intel + NVIDIA laptops Chromium renders on the iGPU by default, and the
// workaround would only cost them native Wayland, GPU compositing and VA-API
// (plus a relaunch on every start).

const GPU_PROFILES = ['auto', 'nvidia', 'default'];
const DRM_DIR = '/sys/class/drm';

// [{ node: '/dev/dri/renderD128', driver: 'amdgpu' }, ...] for every DRM
// render node; [] if sysfs can't be read (some sandboxes).
function listRenderNodes({ readdirSync = fs.readdirSync, readlinkSync = fs.readlinkSync } = {}) {
  let names;
  try { names = readdirSync(DRM_DIR); } catch { return []; }
  return names
    .filter(name => /^renderD\d+$/.test(name))
    .sort()
    .map(name => {
      let driver = null;
      try { driver = path.basename(readlinkSync(`${DRM_DIR}/${name}/device/driver`)); } catch { /* unknown */ }
      return { node: `/dev/dri/${name}`, driver };
    });
}

// PRIME render offload explicitly asks for the NVIDIA GPU.
function isPrimeOffload(env = {}) {
  return env.__NV_PRIME_RENDER_OFFLOAD === '1' || env.__GLX_VENDOR_LIBRARY_NAME === 'nvidia';
}

// A requested render node (config gpuRenderNode) must be /dev/dri/renderD* or
// a symlink to one; anything else is ignored. Returns the path as given.
function resolveRenderNode(requested, realpath = fs.realpathSync) {
  if (!requested) return null;
  try {
    return /^\/dev\/dri\/renderD\d+$/.test(realpath(requested)) ? requested : null;
  } catch {
    return null;
  }
}

// Pure decision. Returns { profile: 'nvidia' | 'default', reason }.
//   mode:              'auto' | 'nvidia' | 'default' (user override)
//   nodes:             listRenderNodes() output
//   renderNode:        resolved render-node override, or null
//   realpath:          to map renderNode to its /dev/dri/renderD* target
//   env:               process.env (PRIME offload variables)
//   nvidiaDriverLoaded: /proc/driver/nvidia/version exists
function chooseGpuProfile({ mode = 'auto', nodes = [], renderNode = null, realpath = p => p, env = {}, nvidiaDriverLoaded = false } = {}) {
  if (mode === 'nvidia' || mode === 'default') return { profile: mode, reason: `gpuProfile=${mode}` };
  if (!nvidiaDriverLoaded) return { profile: 'default', reason: 'no NVIDIA driver' };

  if (renderNode) {
    let target = renderNode;
    try { target = realpath(renderNode); } catch { /* keep as given */ }
    const node = nodes.find(n => n.node === target);
    if (node) return { profile: node.driver === 'nvidia' ? 'nvidia' : 'default', reason: `render node ${renderNode} (${node.driver})` };
  }
  if (isPrimeOffload(env)) return { profile: 'nvidia', reason: 'PRIME render offload requested' };
  // Can't see the render nodes: keep the old "driver loaded" behaviour.
  if (nodes.length === 0) return { profile: 'nvidia', reason: 'NVIDIA driver loaded, render nodes unknown' };
  if (nodes.every(n => n.driver === 'nvidia')) return { profile: 'nvidia', reason: 'all render nodes are NVIDIA' };
  return { profile: 'default', reason: `renders on ${nodes.filter(n => n.driver !== 'nvidia').map(n => `${n.node} (${n.driver})`).join(', ')}` };
}

module.exports = { GPU_PROFILES, listRenderNodes, isPrimeOffload, resolveRenderNode, chooseGpuProfile };
