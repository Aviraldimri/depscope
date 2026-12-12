process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret';

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const User = require('../src/models/User');
const Project = require('../src/models/Project');
const Scan = require('../src/models/Scan');

let mongod;
let aliceToken;
let bobToken;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Project.init(); // build the unique (user, name) index before the duplicate-name test
}, 120000);

beforeEach(async () => {
  aliceToken = await registerAndGetToken('alice@example.com');
  bobToken = await registerAndGetToken('bob@example.com');
});

afterEach(async () => {
  await Promise.all([User.deleteMany({}), Project.deleteMany({}), Scan.deleteMany({})]);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

// Helper: create a user through the API and return their token.
async function registerAndGetToken(email) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Test User', email, password: 'correct-horse-1' });
  return res.body.token;
}

// Helpers: call the API as a given user.
const auth = (token) => ({ Authorization: `Bearer ${token}` });
const createProject = (token, body) => request(app).post('/api/projects').set(auth(token)).send(body);

// Helper: a minimal valid scan stored straight in the database.
function insertScan(projectId, score, grade) {
  return Scan.create({ project: projectId, score, grade });
}

describe('authentication', () => {
  it('returns 401 without a token', async () => {
    const res = await request(app).get('/api/projects');
    expect(res.status).toBe(401);
  });
});

describe('POST /api/projects', () => {
  it('creates a project for the logged-in user', async () => {
    const res = await createProject(aliceToken, {
      name: 'api',
      description: 'Our backend',
      repoUrl: 'https://github.com/example/api',
    });

    expect(res.status).toBe(201);
    expect(res.body.project).toMatchObject({ name: 'api', description: 'Our backend' });
  });

  it('ignores fields the client may not set, such as user', async () => {
    const res = await createProject(aliceToken, { name: 'api', user: new mongoose.Types.ObjectId() });
    const alice = await User.findOne({ email: 'alice@example.com' });

    expect(res.status).toBe(201);
    expect(res.body.project.user).toBe(String(alice._id));
  });

  it('returns 400 when the name is missing', async () => {
    const res = await createProject(aliceToken, { description: 'no name' });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([{ field: 'name', message: expect.any(String) }]);
  });

  it('returns 400 when a field is not a string', async () => {
    const res = await createProject(aliceToken, { name: { $ne: null } });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([{ field: 'name', message: 'name must be a string' }]);
  });

  it('returns 409 for a duplicate name for the same user, but allows it for another user', async () => {
    await createProject(aliceToken, { name: 'api' }).expect(201);

    expect((await createProject(aliceToken, { name: 'api' })).status).toBe(409);
    expect((await createProject(bobToken, { name: 'api' })).status).toBe(201);
  });
});

describe('GET /api/projects', () => {
  it("lists only my projects, newest first, with each one's latest scan", async () => {
    const older = (await createProject(aliceToken, { name: 'older' })).body.project;
    await createProject(aliceToken, { name: 'newer' });
    await createProject(bobToken, { name: 'bobs' });

    await insertScan(older._id, 50, 'D');
    await insertScan(older._id, 92, 'A'); // the latest one

    const res = await request(app).get('/api/projects').set(auth(aliceToken));

    expect(res.status).toBe(200);
    expect(res.body.projects.map((p) => p.name)).toEqual(['newer', 'older']);
    expect(res.body.projects[0].latestScan).toBeNull();
    expect(res.body.projects[1].latestScan).toEqual({ score: 92, grade: 'A', createdAt: expect.any(String) });
  });
});

describe('GET / PATCH / DELETE /api/projects/:id', () => {
  let project;

  beforeEach(async () => {
    project = (await createProject(aliceToken, { name: 'api' })).body.project;
  });

  it('returns my project', async () => {
    const res = await request(app).get(`/api/projects/${project._id}`).set(auth(aliceToken));

    expect(res.status).toBe(200);
    expect(res.body.project.name).toBe('api');
  });

  it('updates name, description and repoUrl', async () => {
    const res = await request(app)
      .patch(`/api/projects/${project._id}`)
      .set(auth(aliceToken))
      .send({ name: 'api-v2', description: 'new', repoUrl: 'https://example.com/repo' });

    expect(res.status).toBe(200);
    expect(res.body.project).toMatchObject({ name: 'api-v2', description: 'new', repoUrl: 'https://example.com/repo' });
  });

  it('returns 400 for an invalid repoUrl', async () => {
    const res = await request(app)
      .patch(`/api/projects/${project._id}`)
      .set(auth(aliceToken))
      .send({ repoUrl: 'javascript:alert(1)' });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([{ field: 'repoUrl', message: expect.any(String) }]);
  });

  it('returns 400 for a description over 1000 characters', async () => {
    const res = await request(app)
      .patch(`/api/projects/${project._id}`)
      .set(auth(aliceToken))
      .send({ description: 'x'.repeat(1001) });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([{ field: 'description', message: expect.any(String) }]);
  });

  it('deletes the project and its scans', async () => {
    await insertScan(project._id, 80, 'B');

    const res = await request(app).delete(`/api/projects/${project._id}`).set(auth(aliceToken));

    expect(res.status).toBe(200);
    expect(await Project.countDocuments()).toBe(0);
    expect(await Scan.countDocuments()).toBe(0);
  });

  it.each(['get', 'patch', 'delete'])("returns 404 when %s targets another user's project", async (method) => {
    const res = await request(app)[method](`/api/projects/${project._id}`).set(auth(bobToken)).send({ name: 'x' });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Project not found');
    // The project is untouched.
    expect((await Project.findById(project._id)).name).toBe('api');
  });

  it('returns 404 for an invalid id', async () => {
    const res = await request(app).get('/api/projects/not-an-id').set(auth(aliceToken));
    expect(res.status).toBe(404);
  });
});
