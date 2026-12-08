const { readKind, writeKind, fitState, sessionStartup } = require('../../app/mainAppWindow/windowState');

const SCREEN = [{ x: 0, y: 0, width: 1920, height: 1040 }];
const DEFAULTS = { width: 1280, height: 800, minWidth: 800, minHeight: 600 };

describe('readKind / writeKind', () => {
  const main = { x: 10, y: 20, width: 1400, height: 900, isMaximized: false };

  it('reads per-kind entries', () => {
    const saved = { main, avd: { width: 1600, height: 900 } };
    expect(readKind(saved, 'avd')).toEqual({ width: 1600, height: 900 });
    expect(readKind({ main }, 'avd')).toBeNull();
  });

  it('reads the old top-level format as the main window', () => {
    expect(readKind(main, 'main')).toBe(main);
    expect(readKind(main, 'avd')).toBeNull();
  });

  it('returns null for missing or garbage files', () => {
    expect(readKind(null, 'main')).toBeNull();
    expect(readKind('x', 'main')).toBeNull();
    expect(readKind([], 'main')).toBeNull();
  });

  it('starts a fresh file from missing or garbage state', () => {
    expect(writeKind(null, 'main', main)).toEqual({ main });
  });

  it('replaces only the written kind', () => {
    const out = writeKind({ main, avd: { width: 1 } }, 'avd', { width: 2 });
    expect(out).toEqual({ main, avd: { width: 2 } });
  });

  it('migrates the old top-level format on write', () => {
    expect(writeKind(main, 'avd', { width: 2 })).toEqual({ main, avd: { width: 2 } });
  });
});

describe('fitState', () => {
  it('uses defaults when nothing is saved', () => {
    expect(fitState(null, SCREEN, DEFAULTS)).toBe(DEFAULTS);
  });

  it('keeps a positioned state that is on screen, drops one that is off screen', () => {
    const on = { x: 100, y: 100, width: 1200, height: 700, isMaximized: false };
    expect(fitState(on, SCREEN, DEFAULTS)).toMatchObject(on);
    expect(fitState({ ...on, x: 1920 }, SCREEN, DEFAULTS)).toBe(DEFAULTS); // display no longer connected
    expect(fitState({ ...on, width: 'big' }, SCREEN, DEFAULTS)).toBe(DEFAULTS);
  });

  it('restores size-only state, clamped to the largest work area', () => {
    expect(fitState({ width: 2560, height: 1440, isMaximized: true }, SCREEN, DEFAULTS))
      .toEqual({ ...DEFAULTS, width: 1920, height: 1040, isMaximized: true });
    expect(fitState({ width: 1600, height: 900 }, SCREEN, DEFAULTS))
      .toEqual({ ...DEFAULTS, width: 1600, height: 900, isMaximized: false });
  });

  it('falls back to default sizes for invalid saved sizes', () => {
    expect(fitState({ width: -5, height: null }, SCREEN, DEFAULTS))
      .toEqual({ ...DEFAULTS, isMaximized: false });
  });

  it('uses defaults when no display is known', () => {
    expect(fitState({ width: 1600, height: 900 }, [], DEFAULTS)).toBe(DEFAULTS);
  });
});

describe('sessionStartup', () => {
  const fitted = { width: 1600, height: 900, isMaximized: true };

  it('remember (default) restores size and maximized state', () => {
    expect(sessionStartup(undefined, fitted)).toEqual({ width: 1600, height: 900, maximize: true, fullscreen: false });
    expect(sessionStartup('remember', { ...fitted, isMaximized: false }).maximize).toBe(false);
  });

  it('maximized and fullscreen override the remembered state', () => {
    expect(sessionStartup('maximized', { ...fitted, isMaximized: false })).toMatchObject({ maximize: true, fullscreen: false });
    expect(sessionStartup('fullscreen', fitted)).toMatchObject({ maximize: false, fullscreen: true });
  });

  it('treats unknown modes as remember', () => {
    expect(sessionStartup('bogus', fitted)).toEqual(sessionStartup('remember', fitted));
  });
});
