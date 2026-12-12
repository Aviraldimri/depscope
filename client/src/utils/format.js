const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

// "12 Dec 2026" style date. Returns "–" for a missing date.
export function formatDate(value) {
  if (!value) return '–';
  return new Date(value).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

// True if the package's last release was more than a year ago.
// Same rule as isStale() in server/src/utils/scoring.js.
export function isStale(dependency) {
  if (!dependency.lastPublishAt) return false;
  return Date.now() - new Date(dependency.lastPublishAt) > ONE_YEAR_MS;
}
