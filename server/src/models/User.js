const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// bcrypt work factor: 10 is ~70ms per hash, slow enough to resist brute force
// while keeping login and the test suite fast.
const SALT_ROUNDS = 10;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [100, 'Name must be at most 100 characters'],
    },
    // lowercase + trim so "Me@X.com " and "me@x.com" are the same account; the unique
    // index then rejects the duplicate (code 11000 -> 409 in errorHandler).
    // 254 is the longest valid email address (RFC 5321).
    // The domain labels exclude "." so there is only one way to match: the check runs in
    // linear time. (A looser [^\s@]+\.[^\s@]+ backtracks quadratically and lets one long
    // request freeze the server.)
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: [254, 'Email must be at most 254 characters'],
      match: [/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/, 'Please provide a valid email address'],
    },
    // select: false keeps the hash out of every query unless a caller explicitly asks
    // for it with .select('+password') (only login does).
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [8, 'Password must be at least 8 characters'],
      select: false,
    },
  },
  {
    timestamps: true,
    // Second line of defence: even a document loaded with the hash never serialises it.
    toJSON: {
      transform(doc, ret) {
        delete ret.password;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Hash on save, only when the password actually changed (so updating the name doesn't
// re-hash an existing hash). Mongoose validates before this hook, so minlength checks
// the plain-text password, not the hash.
userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
});

// Compare a login attempt against the stored hash. The document must have been loaded
// with .select('+password').
userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

module.exports = mongoose.model('User', userSchema);
