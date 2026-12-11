const ApiError = require('../utils/ApiError');
const { verifyToken } = require('../utils/token');
const User = require('../models/User');

// Requires "Authorization: Bearer <token>". On success sets req.user to the user document
// (without the password); otherwise responds 401 through errorHandler.
async function protect(req, res, next) {
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '');
  if (!match) throw new ApiError(401, 'Not authorised: no token provided');

  const payload = verifyToken(match[1]);

  // Look the user up rather than trusting the token alone, so a deleted account's
  // still-unexpired token stops working immediately.
  const user = await User.findById(payload.id);
  if (!user) throw new ApiError(401, 'Not authorised: user no longer exists');

  req.user = user;
  next();
}

module.exports = { protect };
