const ApiError = require('./ApiError');

const DEFAULT_MAX_DEPENDENCIES = 200;

// Ranges that don't point at the npm registry, so we can't look them up there.
// Each rule is checked with "startsWith". "http" also matches "https".
const SKIP_RULES = [
  { prefix: 'git+', reason: 'Git dependency' },
  { prefix: 'github:', reason: 'GitHub dependency' },
  { prefix: 'file:', reason: 'Local file dependency' },
  { prefix: 'link:', reason: 'Linked local package' },
  { prefix: 'workspace:', reason: 'Workspace package' },
  { prefix: 'http', reason: 'URL dependency' },
];

// npm's rules for a package name: at most 214 characters, an optional "@scope/" prefix, then
// letters, digits, "-", ".", "_" or "~", not starting with "." or "_". Uppercase is allowed
// because some old packages (e.g. "JSONStream") have it. Checking this stops names like
// "x/../../other" or "pkg?a=1" being sent to the registry or shown in an install command.
const MAX_NAME_LENGTH = 214;
const VALID_NAME = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/i;

function isValidPackageName(name) {
  return name.length <= MAX_NAME_LENGTH && VALID_NAME.test(name);
}

// Turns the text into an object, or throws a 400 if it isn't a JSON object.
function readJson(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ApiError(400, 'package.json is not valid JSON');
  }

  // "null", "42" or "[]" are valid JSON, but not a valid package.json.
  const isPlainObject = data !== null && typeof data === 'object' && !Array.isArray(data);
  if (!isPlainObject) {
    throw new ApiError(400, 'package.json is not valid JSON');
  }
  return data;
}

// Read the limit at call time (not at load) so tests and dotenv can set it first.
// Falls back to the default if the value is missing or not a positive whole number.
function getMaxDependencies() {
  const value = Number(process.env.MAX_DEPENDENCIES_PER_SCAN);
  if (Number.isInteger(value) && value > 0) {
    return value;
  }
  return DEFAULT_MAX_DEPENDENCIES;
}

// Returns a short reason if this range should be skipped, or null if it's a normal npm range.
function getSkipReason(range) {
  for (const rule of SKIP_RULES) {
    if (range.startsWith(rule.prefix)) {
      return rule.reason;
    }
  }
  return null;
}

// Turns { "express": "^5.1.0", ... } into a list of dependency entries.
// "deps" may be missing from package.json, so default to an empty object.
function toDependencyList(deps = {}, type) {
  const list = [];
  for (const [name, range] of Object.entries(deps)) {
    const declaredRange = String(range);
    const reason = isValidPackageName(name) ? getSkipReason(declaredRange) : 'Invalid package name';
    list.push({
      name,
      type,
      declaredRange,
      status: reason ? 'skipped' : 'ok',
      reason, // null when status is "ok", so every entry has the same shape
    });
  }
  return list;
}

// Main function: package.json text in, list of dependencies out.
function parsePackageJson(text) {
  const pkg = readJson(text);

  const prod = toDependencyList(pkg.dependencies, 'prod');
  const dev = toDependencyList(pkg.devDependencies, 'dev');
  const all = [...prod, ...dev];

  if (all.length === 0) {
    throw new ApiError(400, 'No dependencies found');
  }

  const max = getMaxDependencies();
  if (all.length > max) {
    throw new ApiError(400, `Too many dependencies: found ${all.length}, the limit is ${max}`);
  }

  return all;
}

module.exports = parsePackageJson;
