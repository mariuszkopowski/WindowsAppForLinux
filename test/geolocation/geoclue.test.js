const { toPosition, createLocator } = require('../../app/geolocation/geoclue');

const RAW = {
  Latitude: 51.5, Longitude: -0.12, Accuracy: 25000,
  Altitude: -1.7976931348623157e308, Speed: -1, Heading: -1,
  Timestamp: [1765000000, 250000],
};

describe('toPosition', () => {
  it('maps GeoClue properties to a GeolocationPosition-shaped object', () => {
    expect(toPosition(RAW)).toEqual({
      coords: {
        latitude: 51.5, longitude: -0.12, accuracy: 25000,
        altitude: null, altitudeAccuracy: null, heading: null, speed: null,
      },
      timestamp: 1765000000250,
    });
  });

  it('keeps known altitude, speed and heading', () => {
    const p = toPosition({ ...RAW, Altitude: 216, Speed: 0, Heading: 90 });
    expect(p.coords).toMatchObject({ altitude: 216, speed: 0, heading: 90 });
  });

  it('falls back to now when Timestamp is missing', () => {
    expect(toPosition({ Latitude: 1, Longitude: 2, Accuracy: 10 }, 42).timestamp).toBe(42);
  });

  it('throws when there is no fix', () => {
    expect(() => toPosition({})).toThrow('no location');
    expect(() => toPosition(null)).toThrow();
  });
});

describe('createLocator', () => {
  it('caches a fix for the TTL and re-queries after it', async () => {
    let t = 0;
    const query = jest.fn().mockResolvedValue(RAW);
    const loc = createLocator({ query, now: () => t, ttlMs: 1000 });
    await loc.get();
    t = 999;
    await loc.get();
    expect(query).toHaveBeenCalledTimes(1);
    t = 1000;
    await loc.get();
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('shares one in-flight query between concurrent callers', async () => {
    const query = jest.fn().mockResolvedValue(RAW);
    const loc = createLocator({ query });
    const [a, b] = await Promise.all([loc.get(), loc.get()]);
    expect(query).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
  });

  it('caches a failure for failTtlMs, then retries', async () => {
    let t = 0;
    const query = jest.fn().mockRejectedValueOnce(new Error('dbus down')).mockResolvedValue(RAW);
    const loc = createLocator({ query, now: () => t, failTtlMs: 1000 });
    await expect(loc.get()).rejects.toThrow('dbus down');
    t = 999;
    await expect(loc.get()).rejects.toThrow('dbus down');
    expect(query).toHaveBeenCalledTimes(1);
    t = 1000;
    await expect(loc.get()).resolves.toHaveProperty('coords.latitude', 51.5);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('caches an empty GeoClue answer (no fix) as a failure', async () => {
    const query = jest.fn().mockResolvedValue({});
    const loc = createLocator({ query, now: () => 0 });
    await expect(loc.get()).rejects.toThrow('no location');
    await expect(loc.get()).rejects.toThrow('no location');
    expect(query).toHaveBeenCalledTimes(1);
  });
});
