const FIX_FIRST_LIMIT = 5;

// Builds the "Fix first" list from a scan's dependencies.
//
// Why this exists: the server sends `fixFirst` only in the response to a new scan.
// When we load an older scan with GET /api/scans/:id, it isn't included, so we build
// the same list here. Keep this in step with getFixFirst() in
// server/src/controllers/scanController.js.
export function buildFixFirst(dependencies) {
  return dependencies
    .filter((dep) => dep.status === 'ok' && dep.score < 100)
    .sort((a, b) => a.score - b.score) // worst first
    .slice(0, FIX_FIRST_LIMIT)
    .map((dep) => ({
      name: dep.name,
      resolvedVersion: dep.resolvedVersion,
      latestVersion: dep.latestVersion,
      updateType: dep.updateType,
      deprecationMessage: dep.deprecationMessage,
      command: `npm install ${dep.type === 'dev' ? '-D ' : ''}${dep.name}@latest`,
    }));
}
