const mongoose = require('mongoose');
const Project = require('../models/Project');
const Scan = require('../models/Scan');
const ApiError = require('../utils/ApiError');
const parsePackageJson = require('../utils/parsePackageJson');
const { getManyPackages } = require('../services/registryClient');
const { scoreDependency, scoreProject } = require('../utils/scoring');
const { findMyProject } = require('./projectController');

const FIX_FIRST_LIMIT = 5;

// Copies only the fields the Scan dependency schema stores, with null for anything missing,
// so every row in a scan has the same shape.
function toScanRow(row) {
  return {
    name: row.name,
    type: row.type,
    declaredRange: row.declaredRange,
    resolvedVersion: row.resolvedVersion ?? null,
    latestVersion: row.latestVersion ?? null,
    updateType: row.updateType ?? 'unknown',
    lastPublishAt: row.lastPublishAt ?? null,
    deprecated: row.deprecated ?? false,
    deprecationMessage: row.deprecationMessage ?? null,
    score: row.score ?? null,
    status: row.status,
    error: row.error ?? null,
  };
}

// Turns the parsed dependencies plus registry results into the rows we store.
async function buildRows(deps) {
  const okDeps = deps.filter((dep) => dep.status === 'ok');
  // getManyPackages returns results in the same order as the names we pass,
  // so lookups[i] belongs to okDeps[i].
  const lookups = await getManyPackages(okDeps.map((dep) => dep.name));

  const checkedRows = okDeps.map((dep, i) => {
    const lookup = lookups[i];
    if (lookup.error) {
      return toScanRow({ ...dep, status: 'error', error: lookup.error });
    }
    return toScanRow(scoreDependency(dep, lookup.info));
  });

  // Skipped deps (git+, file:, ...) are kept so the user sees why they weren't checked.
  // The parser puts the reason in "reason"; the Scan schema calls it "error".
  const skippedRows = deps
    .filter((dep) => dep.status === 'skipped')
    .map((dep) => toScanRow({ ...dep, error: dep.reason }));

  return [...checkedRows, ...skippedRows];
}

// The upgrade command shown next to each "fix first" item.
function getInstallCommand(row) {
  const devFlag = row.type === 'dev' ? '-D ' : '';
  return `npm install ${devFlag}${row.name}@latest`;
}

// Update types where upgrading actually moves you to a newer version.
const UPGRADABLE = ['patch', 'minor', 'major'];

// The worst few checked dependencies (lowest score first) that the user can act on:
// ones with a newer version to upgrade to, or deprecated ones that need replacing.
// A package that's already on its latest version but lost points only for being old
// (no release in a year) is left out: there's nothing to install.
function getFixFirst(rows) {
  return rows
    .filter((row) => row.status === 'ok' && row.score < 100)
    .filter((row) => UPGRADABLE.includes(row.updateType) || row.deprecated)
    .sort((a, b) => a.score - b.score)
    .slice(0, FIX_FIRST_LIMIT)
    .map((row) => ({
      name: row.name,
      resolvedVersion: row.resolvedVersion,
      latestVersion: row.latestVersion,
      updateType: row.updateType,
      deprecationMessage: row.deprecationMessage,
      // Deprecated and already on latest: installing @latest wouldn't help, so no command.
      command: UPGRADABLE.includes(row.updateType) ? getInstallCommand(row) : null,
    }));
}

// POST /api/projects/:id/scans   body: { packageJson: "<package.json text>" }
async function createScan(req, res) {
  const startedAt = Date.now();
  const project = await findMyProject(req.params.id, req.user._id);

  const text = req.body?.packageJson;
  if (typeof text !== 'string') {
    throw new ApiError(400, 'packageJson must be a string');
  }

  const deps = parsePackageJson(text); // throws a 400 for bad JSON or no dependencies
  const rows = await buildRows(deps);
  const { score, grade, summary } = scoreProject(rows);

  // score is null when every dependency was skipped or failed: there's nothing to grade.
  if (score === null) {
    throw new ApiError(400, 'None of the dependencies could be checked on npm');
  }

  const scan = await Scan.create({
    project: project._id,
    score,
    grade,
    summary,
    durationMs: Date.now() - startedAt,
    dependencies: rows,
  });

  res.status(201).json({ success: true, scan, fixFirst: getFixFirst(rows) });
}

// GET /api/projects/:id/scans  (score history, without the full dependency lists)
async function listScans(req, res) {
  const project = await findMyProject(req.params.id, req.user._id);

  // _id breaks ties when two scans were created in the same millisecond.
  const scans = await Scan.find({ project: project._id })
    .sort({ createdAt: -1, _id: -1 })
    .select('createdAt score grade summary');

  res.json({ success: true, scans });
}

// GET /api/scans/:id
async function getScan(req, res) {
  const notFound = new ApiError(404, 'Scan not found');
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound;

  const scan = await Scan.findById(req.params.id);
  if (!scan) throw notFound;

  // A scan has no owner of its own: it belongs to whoever owns its project.
  const ownsProject = await Project.exists({ _id: scan.project, user: req.user._id });
  if (!ownsProject) throw notFound;

  res.json({ success: true, scan });
}

module.exports = { createScan, listScans, getScan };
