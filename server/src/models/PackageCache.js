const mongoose = require('mongoose');

// How long registry data stays cached. Read once when the model loads, so dotenv must be
// configured first (server.js does this). Invalid or missing values fall back to 6 hours.
const ttlHours = Number(process.env.CACHE_TTL_HOURS);
const CACHE_TTL_SECONDS = (Number.isFinite(ttlHours) && ttlHours > 0 ? ttlHours : 6) * 60 * 60;

// A trimmed copy of the npm registry metadata for one package: only the fields scanning
// needs, not the full (often multi-MB) registry document.
const packageCacheSchema = new mongoose.Schema({
  // npm package names are unique, so the name is the lookup key. The unique index also
  // stops two concurrent scans from inserting the same package twice (use upserts).
  name: { type: String, required: true, unique: true, trim: true },
  latestVersion: { type: String, default: null },
  // Every published version, so semver can work out what any declared range resolves to.
  versions: { type: [String], default: [] },
  lastPublishAt: { type: Date, default: null },
  deprecated: { type: Boolean, default: false },
  // npm's explanation for the deprecation (e.g. "use X instead"); null if not deprecated.
  deprecationMessage: { type: String, default: null },
  // When the data was fetched from the registry. MongoDB's TTL monitor deletes the document
  // once fetchedAt is older than CACHE_TTL_SECONDS, so the next scan refetches fresh data
  // without any cleanup code of ours. Refreshing an entry must reset fetchedAt.
  // Note: MongoDB only applies a TTL change to an existing index if the index is changed
  // (collMod or drop and recreate); editing CACHE_TTL_HOURS alone won't update it.
  // The TTL monitor also runs about once a minute, so expiry isn't to-the-second.
  fetchedAt: { type: Date, required: true, default: Date.now },
});

packageCacheSchema.index({ fetchedAt: 1 }, { expireAfterSeconds: CACHE_TTL_SECONDS });

module.exports = mongoose.model('PackageCache', packageCacheSchema);
