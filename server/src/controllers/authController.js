const bcrypt = require('bcryptjs');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const { signToken } = require('../utils/token');

// Same message for unknown email and wrong password, so login can't be used to find out
// which emails have accounts.
const INVALID_CREDENTIALS = 'Invalid email or password';

// A real bcrypt hash of a random string. When the email doesn't exist we still compare
// against this, so "no such user" takes as long as "wrong password" (no timing leak).
const DUMMY_HASH = bcrypt.hashSync('depscope-timing-dummy', 10);

// Reject missing fields and non-strings up front. Non-strings matter: a body like
// { "email": { "$ne": null } } would otherwise reach findOne() as a query operator.
function requireStrings(body, fields) {
  const errors = fields
    .filter((f) => typeof body?.[f] !== 'string' || body[f].trim() === '')
    .map((f) => ({ field: f, message: `${f} is required` }));
  if (errors.length) throw new ApiError(400, 'Validation failed', errors);
}

// Only the fields the client needs; never the password hash.
function authResponse(user) {
  return { success: true, token: signToken(user._id), user: user.toJSON() };
}

// Longest valid email address (RFC 5321). Checked before anything else touches the value.
const MAX_EMAIL_LENGTH = 254;
// bcrypt silently ignores everything past 72 bytes, so longer passwords would be
// weaker than they look; reject them instead.
const MAX_PASSWORD_BYTES = 72;

// POST /api/auth/register
async function register(req, res) {
  requireStrings(req.body, ['name', 'email', 'password']);
  const { name, email, password } = req.body; // pick fields: no mass assignment

  const errors = [];
  if (email.length > MAX_EMAIL_LENGTH) {
    errors.push({ field: 'email', message: `Email must be at most ${MAX_EMAIL_LENGTH} characters` });
  }
  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    errors.push({ field: 'password', message: `Password must be at most ${MAX_PASSWORD_BYTES} bytes` });
  }
  if (errors.length) throw new ApiError(400, 'Validation failed', errors);

  // Friendly 409 in the common case; the unique index still catches a race (also 409).
  if (await User.exists({ email: email.trim().toLowerCase() })) {
    throw new ApiError(409, 'email already exists');
  }

  const user = await User.create({ name, email, password });
  res.status(201).json(authResponse(user));
}

// POST /api/auth/login
async function login(req, res) {
  requireStrings(req.body, ['email', 'password']);
  const { email, password } = req.body;

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+password');
  const ok = user
    ? await user.comparePassword(password)
    : await bcrypt.compare(password, DUMMY_HASH).then(() => false);

  if (!ok) throw new ApiError(401, INVALID_CREDENTIALS);
  res.json(authResponse(user));
}

// GET /api/auth/me (protect has already loaded req.user without the password)
async function me(req, res) {
  res.json({ success: true, user: req.user.toJSON() });
}

module.exports = { register, login, me };
