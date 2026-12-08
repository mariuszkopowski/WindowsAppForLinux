const { createCrashReloader } = require('../../app/mainAppWindow/helpers');

describe('createCrashReloader', () => {
  it.each(['crashed', 'killed', 'oom', 'abnormal-exit'])('reloads after %s', (reason) => {
    expect(createCrashReloader()({ reason })).toBe(true);
  });

  it('does not reload on clean exit or missing details', () => {
    const shouldReload = createCrashReloader();
    expect(shouldReload({ reason: 'clean-exit' })).toBe(false);
    expect(shouldReload(undefined)).toBe(false);
  });

  it('stops after maxCrashes within the window, and resumes once they age out', () => {
    let t = 0;
    const shouldReload = createCrashReloader({ maxCrashes: 3, windowMs: 1000, now: () => t });
    expect([1, 2, 3].map(() => shouldReload({ reason: 'crashed' }))).toEqual([true, true, true]);
    t = 500;
    expect(shouldReload({ reason: 'crashed' })).toBe(false);
    t = 1600;
    expect(shouldReload({ reason: 'crashed' })).toBe(true);
  });

  it('keeps a separate count per reloader (per window)', () => {
    const a = createCrashReloader({ maxCrashes: 1 });
    const b = createCrashReloader({ maxCrashes: 1 });
    expect(a({ reason: 'crashed' })).toBe(true);
    expect(a({ reason: 'crashed' })).toBe(false);
    expect(b({ reason: 'crashed' })).toBe(true);
  });
});
