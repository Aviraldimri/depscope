process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret';

// Replace the registry client with Jest mocks, so these tests never call npm.
jest.mock('../src/services/registryClient');

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const User = require('../src/models/User');
const Project = require('../src/models/Project');
const Scan = require('../src/models/Scan');
const { getManyPackages } = require('../src/services/registryClient');

const DAY_MS = 24 * 60 * 60 * 1000;

let mongod;
let aliceToken;
let bobToken;
let project;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 120000);

beforeEach(async () => {
  aliceToken = await registerAndGetToken('alice@example.com');
  bobToken = await registerAndGetToken('bob@example.com');
  project = (await request(app).post('/api/projects').set(auth(aliceToken)).send({ name: 'api' })).body.project;
  useFakeRegistry(FAKE_REGISTRY);
});

afterEach(async () => {
  getManyPackages.mockReset();
  await Promise.all([User.deleteMany({}), Project.deleteMany({}), Scan.deleteMany({})]);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

// Helper: registry info for a package released recently.
function makeInfo(latestVersion, versions) {
  return {
    latestVersion,
    versions,
    lastPublishAt: new Date(Date.now() - 30 * DAY_MS),
    deprecated: false,
    deprecationMessage: null,
  };
}

// The packages our fake npm knows about. Anything else is "not found".
const FAKE_REGISTRY = {
  fresh: makeInfo('2.0.0', ['1.0.0', '2.0.0']),
  behind: makeInfo('2.0.0', ['1.0.0', '2.0.0']),
  devtool: makeInfo('1.1.0', ['1.0.0', '1.1.0']),
  ghost: makeInfo('1.0.0', ['1.0.0']),
};

// Makes the mocked getManyPackages answer from the given registry object.
function useFakeRegistry(registry) {
  getManyPackages.mockImplementation(async (names) =>
    names.map((name) =>
      registry[name] ? { name, info: { name, ...registry[name] } } : { name, error: 'Package not found on npm' }
    )
  );
}

async function registerAndGetToken(email) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Test User', email, password: 'correct-horse-1' });
  return res.body.token;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

// Helper: POST a scan for a project, with the package.json given as an object.
function scan(token, projectId, pkg) {
  return request(app)
    .post(`/api/projects/${projectId}/scans`)
    .set(auth(token))
    .send({ packageJson: JSON.stringify(pkg) });
}

// A package.json that hits every kind of row.
const MIXED_PACKAGE = {
  dependencies: {
    fresh: '^2.0.0', // up to date -> 100
    behind: '^1.0.0', // one major behind -> 60
    missing: '^1.0.0', // not on npm -> error row
    ghost: '^9.0.0', // no version matches -> error row
    gitdep: 'git+https://github.com/example/gitdep.git', // skipped
  },
  devDependencies: {
    devtool: '~1.0.0', // minor behind -> 85
  },
};

describe('POST /api/projects/:id/scans', () => {
  it('scores the project, saves the scan and returns it', async () => {
    const res = await scan(aliceToken, project._id, MIXED_PACKAGE);

    expect(res.status).toBe(201);
    // ok rows: fresh 100 (x2), behind 60 (x2), devtool 85 (x1) -> 405 / 5 = 81
    expect(res.body.scan).toMatchObject({ score: 81, grade: 'B', project: project._id });
    expect(res.body.scan.summary).toEqual({
      total: 6,
      upToDate: 1,
      patch: 0,
      minor: 1,
      major: 1,
      deprecated: 0,
      stale: 0,
      skipped: 1,
      unknown: 2,
    });
    expect(typeof res.body.scan.durationMs).toBe('number');
    expect(await Scan.countDocuments()).toBe(1);
  });

  it('only looks up the dependencies that are on npm', async () => {
    await scan(aliceToken, project._id, MIXED_PACKAGE);

    expect(getManyPackages).toHaveBeenCalledWith(['fresh', 'behind', 'missing', 'ghost', 'devtool']);
  });

  it('stores skipped, failed and unmatched dependencies with a reason', async () => {
    const res = await scan(aliceToken, project._id, MIXED_PACKAGE);
    const byName = Object.fromEntries(res.body.scan.dependencies.map((d) => [d.name, d]));

    expect(byName.gitdep).toMatchObject({ status: 'skipped', error: 'Git dependency', score: null });
    expect(byName.missing).toMatchObject({ status: 'error', error: 'Package not found on npm', score: null });
    expect(byName.ghost).toMatchObject({
      status: 'error',
      error: 'No published version matches this range',
      score: null,
    });
    expect(byName.behind).toMatchObject({
      status: 'ok',
      resolvedVersion: '1.0.0',
      latestVersion: '2.0.0',
      updateType: 'major',
      score: 60,
    });
  });

  it('returns a fix-first list, worst first, with install commands', async () => {
    const res = await scan(aliceToken, project._id, MIXED_PACKAGE);

    expect(res.body.fixFirst).toEqual([
      {
        name: 'behind',
        resolvedVersion: '1.0.0',
        latestVersion: '2.0.0',
        updateType: 'major',
        deprecationMessage: null,
        command: 'npm install behind@latest',
      },
      {
        name: 'devtool',
        resolvedVersion: '1.0.0',
        latestVersion: '1.1.0',
        updateType: 'minor',
        deprecationMessage: null,
        command: 'npm install -D devtool@latest',
      },
    ]);
  });

  it('limits the fix-first list to 5 items', async () => {
    // pkg2..pkg8 on "^N.0.0" while latest is 9.0.0: pkg2 is furthest behind (lowest score).
    const registry = {};
    const dependencies = {};
    for (let n = 2; n <= 8; n++) {
      registry[`pkg${n}`] = makeInfo('9.0.0', [`${n}.0.0`, '9.0.0']);
      dependencies[`pkg${n}`] = `^${n}.0.0`;
    }
    useFakeRegistry(registry);

    const res = await scan(aliceToken, project._id, { dependencies });

    expect(res.body.fixFirst.map((f) => f.name)).toEqual(['pkg2', 'pkg3', 'pkg4', 'pkg5', 'pkg6']);
  });

  it('leaves up-to-date packages out of fix-first and gives deprecated ones no command', async () => {
    const twoYearsAgo = new Date(Date.now() - 800 * DAY_MS);
    useFakeRegistry({
      // On its latest version, only penalised for being old: nothing to install.
      oldbutlatest: { ...makeInfo('3.0.0', ['3.0.0']), lastPublishAt: twoYearsAgo },
      // Deprecated and already on its latest version: needs replacing, not upgrading.
      abandoned: { ...makeInfo('2.0.0', ['2.0.0']), deprecated: true, deprecationMessage: 'Use something else' },
      // A normal upgrade.
      behind: makeInfo('2.0.0', ['1.0.0', '2.0.0']),
    });

    const res = await scan(aliceToken, project._id, {
      dependencies: { oldbutlatest: '^3.0.0', abandoned: '^2.0.0', behind: '^1.0.0' },
    });

    const names = res.body.fixFirst.map((f) => f.name);
    expect(names).toEqual(['abandoned', 'behind']);
    expect(res.body.fixFirst[0].command).toBeNull();
    expect(res.body.fixFirst[1].command).toBe('npm install behind@latest');
  });

  it('returns 400 when packageJson is missing', async () => {
    const res = await request(app).post(`/api/projects/${project._id}/scans`).set(auth(aliceToken)).send({});

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('packageJson must be a string');
  });

  it('returns 400 for invalid package.json text', async () => {
    const res = await request(app)
      .post(`/api/projects/${project._id}/scans`)
      .set(auth(aliceToken))
      .send({ packageJson: '{ not json' });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('package.json is not valid JSON');
  });

  it('returns 400 and saves nothing when no dependency could be checked', async () => {
    const res = await scan(aliceToken, project._id, { dependencies: { missing: '^1.0.0', other: '^2.0.0' } });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('None of the dependencies could be checked on npm');
    expect(await Scan.countDocuments()).toBe(0);
  });

  it("returns 404 for another user's project without looking anything up", async () => {
    const res = await scan(bobToken, project._id, MIXED_PACKAGE);

    expect(res.status).toBe(404);
    expect(getManyPackages).not.toHaveBeenCalled();
  });
});

describe('GET /api/projects/:id/scans', () => {
  it('returns the score history, newest first, without dependency lists', async () => {
    const first = (await scan(aliceToken, project._id, MIXED_PACKAGE)).body.scan;
    const second = (await scan(aliceToken, project._id, { dependencies: { fresh: '^2.0.0' } })).body.scan;

    const res = await request(app).get(`/api/projects/${project._id}/scans`).set(auth(aliceToken));

    expect(res.status).toBe(200);
    expect(res.body.scans.map((s) => s._id)).toEqual([second._id, first._id]);
    expect(res.body.scans[0]).toMatchObject({ score: 100, grade: 'A', summary: expect.any(Object) });
    expect(res.body.scans[0].createdAt).toEqual(expect.any(String));
    expect(res.body.scans[0]).not.toHaveProperty('dependencies');
  });

  it("returns 404 for another user's project", async () => {
    const res = await request(app).get(`/api/projects/${project._id}/scans`).set(auth(bobToken));
    expect(res.status).toBe(404);
  });
});

describe('GET /api/scans/:id', () => {
  let saved;

  beforeEach(async () => {
    saved = (await scan(aliceToken, project._id, MIXED_PACKAGE)).body.scan;
  });

  it('returns the full scan to its owner', async () => {
    const res = await request(app).get(`/api/scans/${saved._id}`).set(auth(aliceToken));

    expect(res.status).toBe(200);
    expect(res.body.scan._id).toBe(saved._id);
    expect(res.body.scan.dependencies).toHaveLength(6);
  });

  it("returns 404 for another user's scan", async () => {
    const res = await request(app).get(`/api/scans/${saved._id}`).set(auth(bobToken));

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Scan not found');
  });

  it('returns 404 for an invalid id', async () => {
    const res = await request(app).get('/api/scans/not-an-id').set(auth(aliceToken));
    expect(res.status).toBe(404);
  });

  it('returns 401 without a token', async () => {
    const res = await request(app).get(`/api/scans/${saved._id}`);
    expect(res.status).toBe(401);
  });
});
