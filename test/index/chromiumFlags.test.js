const { buildFeatureFlags, mergeList, buildSwitches, buildGpuSwitches } = require('../../app/chromiumFlags');

const asMap = pairs => Object.fromEntries(pairs);

describe('buildFeatureFlags', () => {
  it('always includes SharedArrayBuffer and CrossOriginOpenerPolicy', () => {
    for (const hwVideoDecode of [true, false]) {
      expect(buildFeatureFlags({ hwVideoDecode })).toEqual(expect.arrayContaining(['SharedArrayBuffer', 'CrossOriginOpenerPolicy']));
    }
  });

  it('uses the Chromium 156 VA-API decode features only with hardware video decode', () => {
    expect(buildFeatureFlags({ hwVideoDecode: true })).toEqual(expect.arrayContaining(['AcceleratedVideoDecodeLinuxGL', 'AcceleratedVideoDecodeLinuxZeroCopyGL']));
    expect(buildFeatureFlags({ hwVideoDecode: false }).join(',')).not.toContain('AcceleratedVideoDecode');
  });
});

describe('mergeList', () => {
  it('returns our list when nothing exists', () => {
    expect(mergeList('', ['A', 'B'])).toBe('A,B');
    expect(mergeList(undefined, ['A'])).toBe('A');
  });

  it('keeps existing entries first and de-duplicates', () => {
    expect(mergeList('X,A', ['A', 'B'])).toBe('X,A,B');
  });

  it('ignores empty and whitespace entries', () => {
    expect(mergeList(' X, ,', ['A'])).toBe('X,A');
  });
});

describe('buildSwitches', () => {
  it('emits each switch exactly once', () => {
    const names = buildSwitches().map(([n]) => n);
    expect(names.filter(n => n === 'enable-features')).toHaveLength(1);
    expect(names.filter(n => n === 'enable-blink-features')).toHaveLength(1);
  });

  it('keeps SharedArrayBuffer/COOP when hardware video decode is off', () => {
    const features = asMap(buildSwitches({ hwVideoDecode: false }))['enable-features'].split(',');
    expect(features).toEqual(['SharedArrayBuffer', 'CrossOriginOpenerPolicy']);
  });

  it('does not use removed/obsolete feature names or switches', () => {
    const all = buildSwitches().map(p => p.join('=')).join(' ');
    for (const gone of ['VaapiVideoDecoder', 'UseOzonePlatform', 'WebRTCPipeWireCapturer', 'disable-dev-shm-usage', 'ozone-platform']) {
      expect(all).not.toContain(gone);
    }
  });

  it('merges with features already on the command line instead of replacing them', () => {
    const map = asMap(buildSwitches({ existing: { 'enable-features': 'Foo', 'enable-blink-features': 'Bar' } }));
    expect(map['enable-features']).toBe(['Foo', ...buildFeatureFlags({ hwVideoDecode: true })].join(','));
    expect(map['enable-blink-features']).toBe('Bar,SharedArrayBuffer');
  });
});

describe('buildGpuSwitches', () => {
  it('disables GPU compositing on NVIDIA', () => {
    expect(buildGpuSwitches(true)).toEqual(['disable-gpu-compositing']);
  });
  it('adds nothing on non-NVIDIA', () => {
    expect(buildGpuSwitches(false)).toEqual([]);
  });
});
