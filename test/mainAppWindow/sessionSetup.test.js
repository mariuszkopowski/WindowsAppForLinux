const { appOrigins, isAppOrigin, permissionAllowed, stripCspReportOnly, clearAvdSessionState, parseUaVersions } = require('../../app/mainAppWindow/helpers');

describe('appOrigins / isAppOrigin', () => {
  it('accepts the portal and web client over https', () => {
    expect(isAppOrigin('https://windows.cloud.microsoft/#/devices')).toBe(true);
    expect(isAppOrigin('https://windows.cloud.microsoft/webclient/avd/x/y')).toBe(true);
  });

  it('rejects other hosts, lookalikes, http and garbage', () => {
    expect(isAppOrigin('https://login.microsoftonline.com/')).toBe(false);
    expect(isAppOrigin('https://adfs.contoso.com/adfs/ls')).toBe(false);
    expect(isAppOrigin('https://windows.cloud.microsoft.evil.example/')).toBe(false);
    expect(isAppOrigin('https://evil.example/windows.cloud.microsoft')).toBe(false);
    expect(isAppOrigin('http://windows.cloud.microsoft/')).toBe(false);
    expect(isAppOrigin(undefined)).toBe(false);
    expect(isAppOrigin('not a url')).toBe(false);
  });

  it('builds the origin set from configured URLs, skipping non-https and garbage', () => {
    const origins = appOrigins([
      'https://rdweb.wvd.azure.us/arm/webclient/index.html',
      'http://insecure.example/',
      'nonsense',
    ]);
    expect([...origins]).toEqual(['https://rdweb.wvd.azure.us']);
    expect(isAppOrigin('https://rdweb.wvd.azure.us/arm/webclient/', origins)).toBe(true);
    expect(isAppOrigin('https://windows.cloud.microsoft/', origins)).toBe(false);
  });
});

describe('permissionAllowed', () => {
  const granted = ['camera', 'microphone', 'notifications', 'media', 'display-capture', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'keyboardLock', 'pointerLock'];
  const denied = ['midi', 'unknown-permission'];

  it('grants geolocation only to the app origins', () => {
    expect(permissionAllowed('geolocation', 'https://windows.cloud.microsoft/#/devices')).toBe(true);
    expect(permissionAllowed('geolocation', 'https://adfs.contoso.com/')).toBe(false);
    expect(permissionAllowed('geolocation')).toBe(false);
    const gov = appOrigins(['https://rdweb.wvd.microsoft.us/arm/webclient/index.html']);
    expect(permissionAllowed('geolocation', 'https://rdweb.wvd.microsoft.us/arm/webclient/', gov)).toBe(true);
  });

  granted.forEach(perm => {
    it(`grants ${perm} to the app origin only`, () => {
      expect(permissionAllowed(perm, 'https://windows.cloud.microsoft/webclient/avd/x/y')).toBe(true);
      expect(permissionAllowed(perm, 'https://login.microsoftonline.com/')).toBe(false);
      expect(permissionAllowed(perm)).toBe(false);
    });
  });

  denied.forEach(perm => {
    it(`denies ${perm}`, () => {
      expect(permissionAllowed(perm, 'https://windows.cloud.microsoft/')).toBe(false);
    });
  });
});

describe('stripCspReportOnly', () => {
  it('removes lowercase content-security-policy-report-only', () => {
    const headers = {
      'content-type': 'text/html',
      'content-security-policy-report-only': 'default-src https:',
    };
    const result = stripCspReportOnly(headers);
    expect(result['content-security-policy-report-only']).toBeUndefined();
    expect(result['content-type']).toBe('text/html');
  });

  it('removes capitalized Content-Security-Policy-Report-Only', () => {
    const headers = { 'Content-Security-Policy-Report-Only': 'default-src https:' };
    const result = stripCspReportOnly(headers);
    expect(result['Content-Security-Policy-Report-Only']).toBeUndefined();
  });

  it('does not mutate the original object', () => {
    const headers = { 'content-security-policy-report-only': 'value' };
    stripCspReportOnly(headers);
    expect(headers['content-security-policy-report-only']).toBe('value');
  });

  it('passes through unrelated headers unchanged', () => {
    const headers = { 'content-type': 'application/json', 'x-frame-options': 'DENY' };
    expect(stripCspReportOnly(headers)).toEqual(headers);
  });

  it('handles empty headers object', () => {
    expect(stripCspReportOnly({})).toEqual({});
  });
});

describe('clearAvdSessionState', () => {
  it('clears indexeddb, sessionstorage, serviceworkers and cachestorage', async () => {
    const clearStorageData = jest.fn().mockResolvedValue(undefined);
    await clearAvdSessionState({ clearStorageData });
    expect(clearStorageData).toHaveBeenCalledWith({
      storages: ['indexeddb', 'sessionstorage', 'serviceworkers', 'cachestorage'],
    });
  });

  it('does not clear localStorage or cookies', () => {
    const clearStorageData = jest.fn().mockResolvedValue(undefined);
    clearAvdSessionState({ clearStorageData });
    const [{ storages }] = clearStorageData.mock.calls[0];
    expect(storages).not.toContain('localstorage');
    expect(storages).not.toContain('cookies');
  });
});

describe('parseUaVersions', () => {
  it('extracts the Edge and Chrome major versions from a standard UA string', () => {
    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0';
    expect(parseUaVersions(ua)).toEqual({ edge: '143', chrome: '143' });
  });

  it('extracts differing Edge/Chrome versions', () => {
    const ua = 'Mozilla/5.0 Chrome/120.0.0.0 Safari/537.36 Edg/121.0.0.0';
    expect(parseUaVersions(ua)).toEqual({ edge: '121', chrome: '120' });
  });

  it('falls back to 143 when the UA has no Edg/ token', () => {
    const ua = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36';
    expect(parseUaVersions(ua)).toEqual({ edge: '143', chrome: '143' });
  });

  it('handles empty/undefined input without throwing', () => {
    expect(() => parseUaVersions(undefined)).not.toThrow();
    expect(parseUaVersions('')).toEqual({ edge: '143', chrome: '143' });
  });
});
