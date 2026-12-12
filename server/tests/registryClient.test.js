process.env.NODE_ENV = 'test';
process.env.NPM_REGISTRY_URL = 'https://registry.test';

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const PackageCache = require('../src/models/PackageCache');
const { getPackageInfo, getManyPackages } = require('../src/services/registryClient');

let mongod;
const realFetch = global.fetch;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await PackageCache.init(); // make sure the unique index on "name" exists before tests run
}, 120000);

beforeEach(() => {
  // Every test gets a fresh fake fetch, so no test ever calls the real npm registry.
  global.fetch = jest.fn();
});

afterEach(async () => {
  await PackageCache.deleteMany({});
  delete process.env.REGISTRY_CONCURRENCY;
});

afterAll(async () => {
  global.fetch = realFetch;
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

// Helper: a trimmed-down npm registry document for a package.
function registryDoc({ latest = '2.1.0', deprecated } = {}) {
  return {
    'dist-tags': { latest },
    versions: {
      '1.0.0': {},
      '2.0.0': {},
      [latest]: deprecated ? { deprecated } : {},
    },
    time: { [latest]: '2026-03-01T10:00:00.000Z' },
  };
}

// Helper: what fetch resolves with. Only the parts registryClient uses.
function fakeResponse(status, body = {}) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe('getPackageInfo', () => {
  it('fetches the package and returns the fields we need', async () => {
    global.fetch.mockResolvedValue(fakeResponse(200, registryDoc()));

    const info = await getPackageInfo('express');

    expect(global.fetch).toHaveBeenCalledWith(
      'https://registry.test/express',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect(info).toEqual({
      name: 'express',
      latestVersion: '2.1.0',
      versions: ['1.0.0', '2.0.0', '2.1.0'],
      lastPublishAt: new Date('2026-03-01T10:00:00.000Z'),
      deprecated: false,
      deprecationMessage: null,
    });
  });

  it('saves the result in the cache and serves the next call from it', async () => {
    global.fetch.mockResolvedValue(fakeResponse(200, registryDoc()));

    const first = await getPackageInfo('express');
    const second = await getPackageInfo('express');

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
    expect(await PackageCache.countDocuments({ name: 'express' })).toBe(1);
  });

  it('encodes the slash in scoped package names', async () => {
    global.fetch.mockResolvedValue(fakeResponse(200, registryDoc()));

    await getPackageInfo('@types/node');

    expect(global.fetch.mock.calls[0][0]).toBe('https://registry.test/@types%2Fnode');
  });

  it('reads the deprecation message from the latest version', async () => {
    global.fetch.mockResolvedValue(fakeResponse(200, registryDoc({ deprecated: 'Use other-pkg instead' })));

    const info = await getPackageInfo('old-pkg');

    expect(info.deprecated).toBe(true);
    expect(info.deprecationMessage).toBe('Use other-pkg instead');
    const cached = await PackageCache.findOne({ name: 'old-pkg' });
    expect(cached.deprecationMessage).toBe('Use other-pkg instead');
  });

  it('throws "Package not found on npm" for a 404 and caches nothing', async () => {
    global.fetch.mockResolvedValue(fakeResponse(404));

    await expect(getPackageInfo('no-such-pkg')).rejects.toThrow('Package not found on npm');
    expect(await PackageCache.countDocuments()).toBe(0);
  });

  it('throws a readable error for other registry failures', async () => {
    global.fetch.mockResolvedValue(fakeResponse(500));

    await expect(getPackageInfo('express')).rejects.toThrow('npm registry returned 500');
  });

  it('throws a readable error when the request times out', async () => {
    const timeout = new Error('The operation was aborted due to timeout');
    timeout.name = 'TimeoutError';
    global.fetch.mockRejectedValue(timeout);

    await expect(getPackageInfo('express')).rejects.toThrow('npm registry timed out');
  });

  it('stores one cache entry when two lookups of the same package run at once', async () => {
    global.fetch.mockResolvedValue(fakeResponse(200, registryDoc()));

    // Both calls miss the cache, so both save; the upsert must not create a duplicate.
    await Promise.all([getPackageInfo('express'), getPackageInfo('express')]);

    expect(await PackageCache.countDocuments({ name: 'express' })).toBe(1);
  });
});

describe('getManyPackages', () => {
  it('returns info or an error for each name, in order, without stopping on a failure', async () => {
    global.fetch.mockImplementation(async (url) =>
      url.endsWith('/missing') ? fakeResponse(404) : fakeResponse(200, registryDoc())
    );

    const results = await getManyPackages(['a', 'missing', 'b']);

    expect(results.map((r) => r.name)).toEqual(['a', 'missing', 'b']);
    expect(results[0].info.latestVersion).toBe('2.1.0');
    expect(results[1]).toEqual({ name: 'missing', error: 'Package not found on npm' });
    expect(results[2].info.latestVersion).toBe('2.1.0');
  });

  it('never has more than REGISTRY_CONCURRENCY requests running at once', async () => {
    process.env.REGISTRY_CONCURRENCY = '3';
    let running = 0;
    let maxRunning = 0;

    // A slow fake fetch that records how many calls overlap.
    global.fetch.mockImplementation(async () => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((resolve) => setTimeout(resolve, 20));
      running -= 1;
      return fakeResponse(200, registryDoc());
    });

    const names = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'];
    const results = await getManyPackages(names);

    expect(results).toHaveLength(7);
    expect(global.fetch).toHaveBeenCalledTimes(7);
    expect(maxRunning).toBe(3);
  });
});
