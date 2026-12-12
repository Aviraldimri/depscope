const semver = require('semver');

// Points taken off a dependency's score (which starts at 100).
const PENALTY = {
  patch: 5,
  minor: 15,
  major: 40,
  extraMajor: 10, // for each major version behind after the first
  olderThanOneYear: 10,
  olderThanTwoYears: 25,
  unpinnedRange: 10,
};

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

// Ranges that accept any version, so an install can jump to a breaking release at any time.
const UNPINNED_RANGES = ['*', 'latest'];

// prod dependencies count twice as much as dev dependencies in the project score.
const TYPE_WEIGHT = { prod: 2, dev: 1 };

// Lowest score for each grade, checked from the top down.
const GRADES = [
  { grade: 'A', min: 90 },
  { grade: 'B', min: 75 },
  { grade: 'C', min: 60 },
  { grade: 'D', min: 40 },
];

// The version the declared range would actually install today (or null if none matches).
function getResolvedVersion(range, info) {
  // "latest" is an npm tag, not a semver range, so semver can't read it.
  if (range === 'latest') {
    return info.latestVersion;
  }
  return semver.maxSatisfying(info.versions, range);
}

// How big the upgrade from resolved to latest is: none, patch, minor, major or unknown.
function getUpdateType(resolved, latest) {
  if (!resolved || !latest) {
    return 'unknown';
  }
  // Already on (or past) the latest release.
  if (semver.gte(resolved, latest)) {
    return 'none';
  }
  // semver.diff can also say "premajor", "preminor", "prepatch" or "prerelease" when a
  // pre-release is involved; we count those as the matching normal update type.
  const diff = semver.diff(resolved, latest);
  if (diff === 'major' || diff === 'premajor') return 'major';
  if (diff === 'minor' || diff === 'preminor') return 'minor';
  return 'patch';
}

// Penalty for falling behind the latest release.
function getLagPenalty(updateType, resolved, latest) {
  if (updateType === 'patch') return PENALTY.patch;
  if (updateType === 'minor') return PENALTY.minor;
  if (updateType === 'major') {
    const majorsBehind = semver.major(latest) - semver.major(resolved);
    return PENALTY.major + PENALTY.extraMajor * (majorsBehind - 1);
  }
  return 0; // none or unknown
}

// Penalty for a package that hasn't had a release in a long time. Only the bigger one applies.
function getAgePenalty(lastPublishAt, now) {
  if (!lastPublishAt) {
    return 0;
  }
  const ageMs = now - new Date(lastPublishAt);
  if (ageMs > 2 * ONE_YEAR_MS) return PENALTY.olderThanTwoYears;
  if (ageMs > ONE_YEAR_MS) return PENALTY.olderThanOneYear;
  return 0;
}

function getRangePenalty(range) {
  return UNPINNED_RANGES.includes(range) ? PENALTY.unpinnedRange : 0;
}

// Scores one dependency (0-100) and returns the full row stored in a Scan.
// "dep" comes from parsePackageJson, "info" from the registry client.
// "now" can be passed in so tests don't depend on today's date.
function scoreDependency(dep, info, now = new Date()) {
  const resolvedVersion = getResolvedVersion(dep.declaredRange, info);

  // The range matches no published version (e.g. "^99.0.0"), so `npm install` would fail.
  // We can't score it: report an error row with no score, like a failed registry lookup.
  if (!resolvedVersion) {
    return {
      ...dep,
      resolvedVersion: null,
      latestVersion: info.latestVersion,
      updateType: 'unknown',
      lastPublishAt: info.lastPublishAt,
      deprecated: info.deprecated,
      deprecationMessage: info.deprecationMessage,
      score: null,
      status: 'error',
      error: 'No published version matches this range',
    };
  }

  const updateType = getUpdateType(resolvedVersion, info.latestVersion);

  let score = 100;
  score -= getLagPenalty(updateType, resolvedVersion, info.latestVersion);
  score -= getAgePenalty(info.lastPublishAt, now);
  score -= getRangePenalty(dep.declaredRange);
  score = Math.max(0, score);

  // A deprecated package should be replaced, however up to date it is.
  if (info.deprecated) {
    score = 0;
  }

  return {
    ...dep,
    resolvedVersion,
    latestVersion: info.latestVersion,
    updateType,
    lastPublishAt: info.lastPublishAt,
    deprecated: info.deprecated,
    deprecationMessage: info.deprecationMessage,
    score,
    status: 'ok',
    error: null,
  };
}

function getGrade(score) {
  for (const { grade, min } of GRADES) {
    if (score >= min) {
      return grade;
    }
  }
  return 'F';
}

// True if the package's last release was more than a year before "now".
function isStale(row, now) {
  return Boolean(row.lastPublishAt) && now - new Date(row.lastPublishAt) > ONE_YEAR_MS;
}

// Counts for the scan summary. Each row lands in exactly one of upToDate / patch / minor /
// major / skipped / unknown, so those add up to total. deprecated and stale are extra flags.
function buildSummary(results, now) {
  const summary = {
    total: results.length,
    upToDate: 0,
    patch: 0,
    minor: 0,
    major: 0,
    deprecated: 0,
    stale: 0,
    skipped: 0,
    unknown: 0,
  };

  for (const row of results) {
    if (row.status === 'skipped') {
      summary.skipped += 1;
      continue;
    }
    if (row.status !== 'ok' || row.updateType === 'unknown') {
      summary.unknown += 1;
    } else if (row.updateType === 'none') {
      summary.upToDate += 1;
    } else {
      summary[row.updateType] += 1; // patch, minor or major
    }

    if (row.status === 'ok' && row.deprecated) summary.deprecated += 1;
    if (row.status === 'ok' && isStale(row, now)) summary.stale += 1;
  }

  return summary;
}

// Scores the whole project: a weighted average of the checked ("ok") dependencies.
// Skipped and errored rows are left out so they don't count as a fake 0.
// Returns score and grade as null when there's nothing to score.
function scoreProject(results, now = new Date()) {
  let weightedTotal = 0;
  let totalWeight = 0;

  for (const row of results) {
    if (row.status !== 'ok') continue;
    const weight = TYPE_WEIGHT[row.type] || 1;
    weightedTotal += row.score * weight;
    totalWeight += weight;
  }

  const summary = buildSummary(results, now);

  if (totalWeight === 0) {
    return { score: null, grade: null, summary };
  }

  const score = Math.round(weightedTotal / totalWeight);
  return { score, grade: getGrade(score), summary };
}

module.exports = { scoreDependency, scoreProject };
