const { uaBrands, clientHintHeaders, spoofClientHints } = require('../../app/mainAppWindow/helpers');

describe('uaBrands', () => {
  it('lists Edge, Chromium and the GREASE brand with major or full versions', () => {
    expect(uaBrands({ edge: '121', chrome: '120' })).toEqual([
      { brand: 'Microsoft Edge', version: '121' },
      { brand: 'Chromium', version: '120' },
      { brand: 'Not_A Brand', version: '99' },
    ]);
    expect(uaBrands({ edge: '156', chrome: '156' }, { full: true })[2]).toEqual({ brand: 'Not_A Brand', version: '99.0.0.0' });
  });
});

describe('spoofClientHints', () => {
  const hints = clientHintHeaders({ edge: '156', chrome: '156' });

  it('always sets the Edge-on-Windows low-entropy hints, replacing Chromium\'s', () => {
    const out = spoofClientHints({ 'sec-ch-ua': '"Chromium";v="156"', 'sec-ch-ua-platform': '"Linux"', Accept: '*/*' }, hints);
    expect(out['sec-ch-ua']).toBe('"Microsoft Edge";v="156", "Chromium";v="156", "Not_A Brand";v="99"');
    expect(out['sec-ch-ua-platform']).toBe('"Windows"');
    expect(out['sec-ch-ua-mobile']).toBe('?0');
    expect(out['sec-ch-ua-platform-version']).toBe('"15.0.0"');
    expect(out.Accept).toBe('*/*');
  });

  it('replaces requested high-entropy hints, matching names case-insensitively', () => {
    const out = spoofClientHints({
      'Sec-CH-UA-Full-Version-List': '"Chromium";v="156.0.8078.100"',
      'sec-ch-ua-arch': '"arm"',
      'Sec-CH-UA-Platform': '"Linux"',
    }, hints);
    expect(out['Sec-CH-UA-Full-Version-List']).toBe('"Microsoft Edge";v="156.0.0.0", "Chromium";v="156.0.0.0", "Not_A Brand";v="99.0.0.0"');
    expect(out['sec-ch-ua-arch']).toBe('"x86"');
    expect(out).not.toHaveProperty('Sec-CH-UA-Platform'); // replaced by the lower-case low-entropy header
    expect(out['sec-ch-ua-platform']).toBe('"Windows"');
  });

  it('does not add high-entropy hints nobody requested', () => {
    const out = spoofClientHints({}, hints);
    for (const name of ['sec-ch-ua-full-version-list', 'sec-ch-ua-arch', 'sec-ch-ua-bitness', 'sec-ch-ua-model']) {
      expect(out).not.toHaveProperty(name);
    }
  });

  it('handles missing headers', () => {
    expect(spoofClientHints(undefined, hints)).toEqual(hints.always);
  });
});
