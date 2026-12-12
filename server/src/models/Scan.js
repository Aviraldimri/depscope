const mongoose = require('mongoose');

// Shared bounds for every 0-100 health score.
const scoreField = { type: Number, min: 0, max: 100 };

// A count in the summary: never negative, 0 when nothing fell in that bucket.
const countField = { type: Number, min: 0, default: 0 };

// One dependency's result inside a scan. Embedded rather than a separate collection
// because a scan's dependencies are always read and written together with the scan,
// are capped in size (MAX_DEPENDENCIES_PER_SCAN), and never change after the scan.
const dependencySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    // prod deps count double in the project score, so the type must be recorded.
    type: { type: String, enum: ['prod', 'dev'], required: true },
    // The range exactly as written in package.json (e.g. "^4.18.0", "git+...").
    declaredRange: { type: String, required: true },
    // Versions are null when they couldn't be worked out (skipped or registry error).
    resolvedVersion: { type: String, default: null },
    latestVersion: { type: String, default: null },
    // How far resolvedVersion is behind latestVersion; "unknown" if either is missing.
    updateType: {
      type: String,
      enum: ['none', 'patch', 'minor', 'major', 'unknown'],
      default: 'unknown',
    },
    lastPublishAt: { type: Date, default: null },
    deprecated: { type: Boolean, default: false },
    // npm's explanation for the deprecation, shown to the user; null if not deprecated.
    deprecationMessage: { type: String, default: null },
    // null for skipped/errored deps so they don't drag the average down as a fake 0.
    score: { ...scoreField, default: null },
    // ok = checked; skipped = not on npm (git+, file:, workspace:); error = registry failed.
    status: { type: String, enum: ['ok', 'skipped', 'error'], default: 'ok' },
    // Human-readable reason for skipped/error, shown in the UI instead of failing the scan.
    error: { type: String, default: null },
  },
  // Subdocuments don't need their own ids; they're only ever addressed through the scan.
  { _id: false }
);

const scanSchema = new mongoose.Schema(
  {
    // A project's score history is "all scans for this project", so this is indexed.
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: [true, 'Scan must belong to a project'],
      index: true,
    },
    score: { ...scoreField, required: true },
    // Standard letter grades; there's no E.
    grade: { type: String, enum: ['A', 'B', 'C', 'D', 'F'], required: true },
    // Pre-computed counts so list and history views don't have to load and count
    // every dependency of every scan.
    summary: {
      total: countField,
      upToDate: countField,
      patch: countField,
      minor: countField,
      major: countField,
      deprecated: countField,
      stale: countField,
      skipped: countField,
      unknown: countField,
    },
    // How long the scan took, to spot slow registry calls or cache misses.
    durationMs: { type: Number, min: 0 },
    dependencies: { type: [dependencySchema], default: [] },
  },
  // createdAt is the scan date that the score history is plotted against.
  { timestamps: true }
);

module.exports = mongoose.model('Scan', scanSchema);
