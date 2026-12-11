const jwt = require('jsonwebtoken');
const ApiError = require('./ApiError');

const TOKEN_EXPIRES_IN = '7d';
// Pin the algorithm so a token can't pick its own (e.g. "none").
const ALGORITHM = 'HS256';

// Read the secret at call time (not at load) so tests and dotenv can set it first.
// A missing secret is a server misconfiguration (500), not the client's fault (401).
function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new ApiError(500, 'JWT_SECRET is not set');
  return secret;
}

// The token only carries the user id; everything else is loaded fresh from the DB.
function signToken(userId) {
  return jwt.sign({ id: String(userId) }, getSecret(), {
    algorithm: ALGORITHM,
    expiresIn: TOKEN_EXPIRES_IN,
  });
}

// Returns the payload, or throws ApiError 401 for any bad, expired or not-yet-valid token.
function verifyToken(token) {
  const secret = getSecret();
  try {
    return jwt.verify(token, secret, { algorithms: [ALGORITHM] });
  } catch {
    throw new ApiError(401, 'Invalid or expired token');
  }
}

module.exports = { signToken, verifyToken };
