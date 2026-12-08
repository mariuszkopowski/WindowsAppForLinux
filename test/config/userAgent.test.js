const { FALLBACK_MAJOR, engineMajor, edgeWindowsUserAgent, isStaleBuiltinUserAgent } = require('../../app/config/userAgent');
const { parseUaVersions } = require('../../app/mainAppWindow/helpers');

describe('engineMajor', () => {
  it('takes the major version of the bundled Chromium', () => {
    expect(engineMajor({ chrome: '156.0.8078.100' })).toBe('156');
  });

  it('falls back outside Electron or on garbage', () => {
    expect(engineMajor({})).toBe(FALLBACK_MAJOR);
    expect(engineMajor({ chrome: 'abc' })).toBe(FALLBACK_MAJOR);
    expect(engineMajor(undefined)).toBe(FALLBACK_MAJOR);
  });
});

describe('edgeWindowsUserAgent', () => {
  it('claims Edge on Windows with matching Chrome/Edg majors', () => {
    const ua = edgeWindowsUserAgent('157');
    expect(ua).toMatch(/^Mozilla\/5\.0 \(Windows NT 10\.0; Win64; x64\)/);
    expect(parseUaVersions(ua)).toEqual({ edge: '157', chrome: '157' });
  });

  it('is the default config userAgent', () => {
    expect(require('../../app/config/options').userAgent).toBe(edgeWindowsUserAgent());
  });
});

describe('isStaleBuiltinUserAgent', () => {
  it('flags the built-in template with a version older than the engine', () => {
    expect(isStaleBuiltinUserAgent(edgeWindowsUserAgent('143'), '156')).toBe(true);
  });

  it('keeps the current or a newer built-in UA', () => {
    expect(isStaleBuiltinUserAgent(edgeWindowsUserAgent('156'), '156')).toBe(false);
    expect(isStaleBuiltinUserAgent(edgeWindowsUserAgent('160'), '156')).toBe(false);
  });

  it('keeps custom UAs and handles missing values', () => {
    expect(isStaleBuiltinUserAgent(edgeWindowsUserAgent('143').replace('Win64', 'WOW64'), '156')).toBe(false);
    expect(isStaleBuiltinUserAgent(edgeWindowsUserAgent('143').replace('Edg/143', 'Edg/142'), '156')).toBe(false);
    expect(isStaleBuiltinUserAgent('custom-ua-string', '156')).toBe(false);
    expect(isStaleBuiltinUserAgent(undefined, '156')).toBe(false);
  });
});
