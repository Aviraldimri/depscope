process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret';

const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const User = require('../src/models/User');

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 120000);

afterEach(async () => {
  await User.deleteMany({});
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

const validUser = { name: 'Ada Lovelace', email: 'ada@example.com', password: 'correct-horse-1' };

const register = (body = validUser) => request(app).post('/api/auth/register').send(body);
const login = (body) => request(app).post('/api/auth/login').send(body);
const me = (authHeader) => {
  const req = request(app).get('/api/auth/me');
  return authHeader === undefined ? req : req.set('Authorization', authHeader);
};

async function storedHash(email = validUser.email) {
  const user = await User.findOne({ email }).select('+password');
  return user.password;
}

describe('POST /api/auth/register', () => {
  it('creates the user and returns 201 with a token and the user without a password', async () => {
    const res = await register();

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toMatchObject({ name: validUser.name, email: validUser.email });
    expect(res.body.user).not.toHaveProperty('password');

    const payload = jwt.verify(res.body.token, process.env.JWT_SECRET);
    expect(payload.id).toBe(res.body.user._id);
  });

  it('stores a hash, not the plain password, and never returns the hash', async () => {
    const res = await register();
    const hash = await storedHash();

    expect(hash).not.toBe(validUser.password);
    expect(JSON.stringify(res.body)).not.toContain(hash);
  });

  it('returns 409 when the email is already registered', async () => {
    await register().expect(201);
    const res = await register({ ...validUser, name: 'Someone Else' });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ success: false, message: expect.stringContaining('already exists') });
  });

  it('returns 409 for the same email in different case and with surrounding spaces', async () => {
    await register().expect(201);
    const res = await register({ ...validUser, email: '  ADA@Example.COM ' });

    expect(res.status).toBe(409);
  });

  it('returns 400 with field errors when all fields are missing', async () => {
    const res = await register({});

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([
        { field: 'name', message: expect.any(String) },
        { field: 'email', message: expect.any(String) },
        { field: 'password', message: expect.any(String) },
      ])
    );
  });

  it('returns 400 naming only the missing field', async () => {
    const res = await register({ name: validUser.name, email: validUser.email });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([{ field: 'password', message: expect.any(String) }]);
  });

  it('returns 400 for non-string fields (e.g. a query operator object)', async () => {
    const res = await register({ ...validUser, email: { $ne: null } });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([{ field: 'email', message: expect.any(String) }]);
  });

  it('returns 400 for a whitespace-only field', async () => {
    const res = await register({ ...validUser, name: '   ' });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([{ field: 'name', message: expect.any(String) }]);
  });

  it('returns 400 when the password is shorter than 8 characters', async () => {
    const res = await register({ ...validUser, password: '1234567' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([{ field: 'password', message: expect.stringContaining('8') }])
    );
    expect(await User.countDocuments()).toBe(0);
  });

  it('accepts a password of exactly 8 characters', async () => {
    const res = await register({ ...validUser, password: '12345678' });

    expect(res.status).toBe(201);
  });

  it('rejects a huge crafted email quickly (no regex backtracking)', async () => {
    const started = Date.now();
    const res = await register({ ...validUser, email: `a@${'.'.repeat(90000)}@` });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([{ field: 'email', message: expect.stringContaining('254') }]);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('runs the email pattern in linear time even within the length limit', () => {
    const { match } = User.schema.path('email').options;
    const re = match[0];
    const started = Date.now();
    re.test(`a@${'.'.repeat(100000)}@`);
    expect(Date.now() - started).toBeLessThan(100);
  });

  it.each(['a@b.co', 'first.last+tag@sub.example.org'])('accepts a valid email: %s', async (email) => {
    const res = await register({ ...validUser, email });

    expect(res.status).toBe(201);
  });

  it.each(['no-at-sign.com', 'a@nodot', 'a@b..com', 'a@.com', 'a@b.com.', 'a b@c.com'])(
    'rejects an invalid email: %s',
    async (email) => {
      const res = await register({ ...validUser, email });

      expect(res.status).toBe(400);
      expect(res.body.errors).toEqual([{ field: 'email', message: expect.any(String) }]);
    }
  );

  it('accepts a 72-byte password and rejects a 73-byte one (bcrypt limit)', async () => {
    expect((await register({ ...validUser, password: 'p'.repeat(72) })).status).toBe(201);

    const res = await register({ ...validUser, email: 'other@example.com', password: 'p'.repeat(73) });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([{ field: 'password', message: expect.stringContaining('72') }]);
  });

  it('counts the password limit in bytes, not characters', async () => {
    // 25 three-byte characters = 75 bytes, though only 25 characters long.
    const res = await register({ ...validUser, password: '€'.repeat(25) });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([{ field: 'password', message: expect.stringContaining('72') }]);
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(async () => {
    await register().expect(201);
  });

  it('returns 200 with a token and the user without a password', async () => {
    const res = await login({ email: validUser.email, password: validUser.password });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toMatchObject({ email: validUser.email, name: validUser.name });
    expect(res.body.user).not.toHaveProperty('password');
    expect(JSON.stringify(res.body)).not.toContain(await storedHash());
  });

  it('treats the email case-insensitively and ignores surrounding spaces', async () => {
    const res = await login({ email: '  ADA@EXAMPLE.com ', password: validUser.password });

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(validUser.email);
  });

  it('returns 401 for a wrong password', async () => {
    const res = await login({ email: validUser.email, password: 'wrong-password' });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ success: false, message: 'Invalid email or password' });
  });

  it('returns the same 401 body for an unknown email as for a wrong password', async () => {
    const wrongPassword = await login({ email: validUser.email, password: 'wrong-password' });
    const unknownEmail = await login({ email: 'nobody@example.com', password: validUser.password });

    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it('returns 400 when fields are missing', async () => {
    const res = await login({ email: validUser.email });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([{ field: 'password', message: expect.any(String) }]);
  });

  it('returns 400 (not a login) for an operator-object email', async () => {
    const res = await login({ email: { $ne: null }, password: validUser.password });

    expect(res.status).toBe(400);
    expect(res.body).not.toHaveProperty('token');
  });
});

describe('GET /api/auth/me', () => {
  it('returns 401 without a token', async () => {
    const res = await me();

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('returns 401 for a header that is not "Bearer <token>"', async () => {
    const { body } = await register();
    const res = await me(`Token ${body.token}`);

    expect(res.status).toBe(401);
  });

  it('returns 401 for a garbage token', async () => {
    const res = await me('Bearer not.a.jwt');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ success: false, message: 'Invalid or expired token' });
  });

  it('returns 401 for a token signed with a different secret', async () => {
    const { body } = await register();
    const forged = jwt.sign({ id: body.user._id }, 'some-other-secret', { algorithm: 'HS256' });
    const res = await me(`Bearer ${forged}`);

    expect(res.status).toBe(401);
  });

  it('returns 401 for an expired token', async () => {
    const { body } = await register();
    const expired = jwt.sign(
      { id: body.user._id, exp: Math.floor(Date.now() / 1000) - 60 },
      process.env.JWT_SECRET,
      { algorithm: 'HS256' }
    );
    const res = await me(`Bearer ${expired}`);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ success: false, message: 'Invalid or expired token' });
  });

  it('returns 401 when the token belongs to a user that no longer exists', async () => {
    const { body } = await register();
    await User.deleteMany({});
    const res = await me(`Bearer ${body.token}`);

    expect(res.status).toBe(401);
  });

  it('returns 200 with the current user (and no password) for a valid token', async () => {
    const { body } = await register();
    const res = await me(`Bearer ${body.token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.user).toMatchObject({ _id: body.user._id, email: validUser.email, name: validUser.name });
    expect(res.body.user).not.toHaveProperty('password');
    expect(JSON.stringify(res.body)).not.toContain(await storedHash());
  });
});
