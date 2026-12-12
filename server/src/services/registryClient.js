const PackageCache = require('../models/PackageCache');
const ApiError = require('../utils/ApiError');

const DEFAULT_REGISTRY_URL = 'https://registry.npmjs.org';
const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_CONCURRENCY = 5;

// Settings are read at call time (not at load) so tests and dotenv can set them first.

function getRegistryUrl() {
  return process.env.NPM_REGISTRY_URL || DEFAULT_REGISTRY_URL;
}

// Returns the env value if it's a positive whole number, otherwise the default.
function readPositiveInt(envValue, fallback) {
  const value = Number(envValue);
  if (Number.isInteger(value) && value > 0) {
    return value;
  }
  return fallback;
}

function getTimeoutMs() {
  return readPositiveInt(process.env.REGISTRY_TIMEOUT_MS, DEFAULT_TIMEOUT_MS);
}

function getConcurrency() {
  return readPositiveInt(process.env.REGISTRY_CONCURRENCY, DEFAULT_CONCURRENCY);
}

// The fields every caller gets back, whether the data came from the cache or from npm.
function pickInfo(source) {
  return {
    name: source.name,
    latestVersion: source.latestVersion,
    versions: source.versions,
    lastPublishAt: source.lastPublishAt,
    deprecated: source.deprecated,
    deprecationMessage: source.deprecationMessage,
  };
}

// Turns the (large) npm registry document into the few fields we need.
function toPackageInfo(name, body) {
  const distTags = body['dist-tags'] || {};
  const allVersions = body.versions || {};
  const times = body.time || {};

  const latestVersion = distTags.latest || null;
  const latestManifest = latestVersion ? allVersions[latestVersion] || {} : {};

  // npm marks a deprecated version by putting the deprecation message (a string)
  // in its "deprecated" field. If the field is missing, the version isn't deprecated.
  const message = latestManifest.deprecated;
  const deprecated = Boolean(message);

  return {
    name,
    latestVersion,
    versions: Object.keys(allVersions),
    lastPublishAt: latestVersion && times[latestVersion] ? new Date(times[latestVersion]) : null,
    deprecated,
    deprecationMessage: deprecated && typeof message === 'string' ? message : null,
  };
}

// Downloads one package's metadata from npm. Throws an ApiError with a readable message on failure.
async function fetchFromRegistry(name) {
  // Scoped packages ("@types/node") must have their slash encoded in the URL: "@types%2Fnode".
  const url = `${getRegistryUrl()}/${name.replace('/', '%2F')}`;

  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(getTimeoutMs()) });
  } catch (err) {
    // AbortSignal.timeout() rejects the fetch with an error named "TimeoutError".
    if (err.name === 'TimeoutError') {
      throw new ApiError(504, 'npm registry timed out');
    }
    throw new ApiError(502, 'Could not reach the npm registry');
  }

  if (response.status === 404) {
    throw new ApiError(404, 'Package not found on npm');
  }
  if (!response.ok) {
    throw new ApiError(502, `npm registry returned ${response.status}`);
  }

  const body = await response.json();
  return toPackageInfo(name, body);
}

// Saves (or refreshes) a package in the cache. An upsert means "update it if it exists,
// insert it if not", so two scans fetching the same package at once can't create duplicates.
// Setting fetchedAt to now restarts the cache's expiry timer (TTL index).
async function saveToCache(info) {
  await PackageCache.findOneAndUpdate(
    { name: info.name },
    { ...info, fetchedAt: new Date() },
    { upsert: true }
  );
}

// Main function: returns the registry info for one package, from the cache if possible.
async function getPackageInfo(name) {
  const cached = await PackageCache.findOne({ name }).lean();
  if (cached) {
    return pickInfo(cached);
  }

  const info = await fetchFromRegistry(name);
  await saveToCache(info);
  return info;
}

// Looks up many packages, a few at a time so we don't flood the registry.
// Returns one entry per name, in the same order: { name, info } or { name, error }.
// allSettled waits for every lookup in the batch, so one failure never stops the rest.
async function getManyPackages(names) {
  const batchSize = getConcurrency();
  const results = [];

  for (let start = 0; start < names.length; start += batchSize) {
    const batch = names.slice(start, start + batchSize);
    const outcomes = await Promise.allSettled(batch.map((name) => getPackageInfo(name)));

    outcomes.forEach((outcome, i) => {
      const name = batch[i];
      if (outcome.status === 'fulfilled') {
        results.push({ name, info: outcome.value });
      } else {
        results.push({ name, error: outcome.reason.message });
      }
    });
  }

  return results;
}

module.exports = { getPackageInfo, getManyPackages };
