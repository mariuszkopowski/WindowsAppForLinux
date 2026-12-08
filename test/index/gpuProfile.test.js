const { listRenderNodes, isPrimeOffload, resolveRenderNode, chooseGpuProfile } = require('../../app/gpuProfile');

const AMD = { node: '/dev/dri/renderD128', driver: 'amdgpu' };
const INTEL = { node: '/dev/dri/renderD128', driver: 'i915' };
const NVIDIA_1 = { node: '/dev/dri/renderD129', driver: 'nvidia' };
const NVIDIA_0 = { node: '/dev/dri/renderD128', driver: 'nvidia' };

describe('listRenderNodes', () => {
  it('lists render nodes with their kernel driver', () => {
    const readdirSync = () => ['card0', 'card1', 'renderD129', 'renderD128', 'version'];
    const readlinkSync = p => ({
      '/sys/class/drm/renderD128/device/driver': '../../../../bus/pci/drivers/amdgpu',
      '/sys/class/drm/renderD129/device/driver': '../../../../bus/pci/drivers/nvidia',
    }[p]);
    expect(listRenderNodes({ readdirSync, readlinkSync })).toEqual([AMD, NVIDIA_1]);
  });

  it('returns [] when sysfs is unreadable and null drivers for unreadable links', () => {
    expect(listRenderNodes({ readdirSync: () => { throw new Error('EACCES'); } })).toEqual([]);
    const nodes = listRenderNodes({ readdirSync: () => ['renderD128'], readlinkSync: () => { throw new Error('ENOENT'); } });
    expect(nodes).toEqual([{ node: '/dev/dri/renderD128', driver: null }]);
  });
});

describe('isPrimeOffload', () => {
  it('detects the PRIME offload variables', () => {
    expect(isPrimeOffload({ __NV_PRIME_RENDER_OFFLOAD: '1' })).toBe(true);
    expect(isPrimeOffload({ __GLX_VENDOR_LIBRARY_NAME: 'nvidia' })).toBe(true);
    expect(isPrimeOffload({ __GLX_VENDOR_LIBRARY_NAME: 'mesa' })).toBe(false);
    expect(isPrimeOffload({})).toBe(false);
  });
});

describe('resolveRenderNode', () => {
  const realpath = p => ({
    '/dev/dri/nvidia-render': '/dev/dri/renderD129',
    '/dev/dri/renderD128': '/dev/dri/renderD128',
    '/dev/dri/nvidia-card': '/dev/dri/card0',
  }[p] ?? (() => { throw new Error('ENOENT'); })());

  it('returns null when nothing is requested', () => {
    expect(resolveRenderNode(null, realpath)).toBeNull();
    expect(resolveRenderNode('', realpath)).toBeNull();
  });

  it('accepts a render node or a symlink to one, returning the path as given', () => {
    expect(resolveRenderNode('/dev/dri/renderD128', realpath)).toBe('/dev/dri/renderD128');
    expect(resolveRenderNode('/dev/dri/nvidia-render', realpath)).toBe('/dev/dri/nvidia-render');
  });

  it('rejects card (primary) nodes and missing paths', () => {
    expect(resolveRenderNode('/dev/dri/nvidia-card', realpath)).toBeNull();
    expect(resolveRenderNode('/dev/dri/renderD200', realpath)).toBeNull();
  });
});

describe('chooseGpuProfile', () => {
  const profile = opts => chooseGpuProfile({ nvidiaDriverLoaded: true, ...opts }).profile;

  it('uses the default path without the NVIDIA driver', () => {
    expect(chooseGpuProfile({ nodes: [AMD] }).profile).toBe('default');
    expect(chooseGpuProfile({ nodes: [] }).profile).toBe('default');
  });

  it('AMD-only and Intel-only -> default', () => {
    expect(profile({ nodes: [AMD], nvidiaDriverLoaded: false })).toBe('default');
    expect(profile({ nodes: [INTEL], nvidiaDriverLoaded: false })).toBe('default');
  });

  it('NVIDIA-only -> nvidia', () => {
    expect(profile({ nodes: [NVIDIA_0] })).toBe('nvidia');
  });

  it('hybrid AMD/Intel + NVIDIA -> default (Chromium renders on the iGPU)', () => {
    expect(profile({ nodes: [AMD, NVIDIA_1] })).toBe('default');
    expect(profile({ nodes: [INTEL, NVIDIA_1] })).toBe('default');
  });

  it('hybrid with PRIME offload requested -> nvidia', () => {
    expect(profile({ nodes: [AMD, NVIDIA_1], env: { __NV_PRIME_RENDER_OFFLOAD: '1' } })).toBe('nvidia');
  });

  it('follows the requested render node', () => {
    const realpath = p => (p === '/dev/dri/by-path/nv' ? '/dev/dri/renderD129' : p);
    expect(profile({ nodes: [AMD, NVIDIA_1], renderNode: '/dev/dri/by-path/nv', realpath })).toBe('nvidia');
    expect(profile({ nodes: [AMD, NVIDIA_1], renderNode: '/dev/dri/renderD128', env: { __NV_PRIME_RENDER_OFFLOAD: '1' } })).toBe('default');
  });

  it('keeps the old behaviour when render nodes are unknown', () => {
    expect(profile({ nodes: [] })).toBe('nvidia');
  });

  it('honours an explicit gpuProfile override', () => {
    expect(profile({ mode: 'default', nodes: [NVIDIA_0] })).toBe('default');
    expect(chooseGpuProfile({ mode: 'nvidia', nodes: [AMD] }).profile).toBe('nvidia');
  });

  it('gives a reason for the log line', () => {
    expect(chooseGpuProfile({ nvidiaDriverLoaded: true, nodes: [AMD, NVIDIA_1] }).reason).toMatch(/renderD128 \(amdgpu\)/);
  });
});
