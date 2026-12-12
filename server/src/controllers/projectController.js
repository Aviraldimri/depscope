const mongoose = require('mongoose');
const Project = require('../models/Project');
const Scan = require('../models/Scan');
const ApiError = require('../utils/ApiError');

// The only fields a client may set on a project. Anything else in the body (user, _id, ...)
// is ignored, so nobody can, for example, move a project to another user.
const EDITABLE_FIELDS = ['name', 'description', 'repoUrl'];

// Finds a project owned by this user, or throws 404. A malformed id, a missing project and
// someone else's project all give the same 404, so the API never reveals other users' ids.
async function findMyProject(id, userId) {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(404, 'Project not found');
  }
  const project = await Project.findOne({ _id: id, user: userId });
  if (!project) {
    throw new ApiError(404, 'Project not found');
  }
  return project;
}

// Copies the editable fields that are present in the body. Each must be a string: an object
// like { "$ne": null } is rejected here instead of reaching the database.
function pickProjectFields(body = {}) {
  const fields = {};
  const errors = [];

  for (const field of EDITABLE_FIELDS) {
    if (body[field] === undefined) continue;
    if (typeof body[field] !== 'string') {
      errors.push({ field, message: `${field} must be a string` });
      continue;
    }
    fields[field] = body[field];
  }

  if (errors.length) {
    throw new ApiError(400, 'Validation failed', errors);
  }
  return fields;
}

// The latest scan's headline numbers for a project, or null if it was never scanned.
async function getLatestScan(projectId) {
  // _id breaks ties when two scans were created in the same millisecond.
  const scan = await Scan.findOne({ project: projectId })
    .sort({ createdAt: -1, _id: -1 })
    .select('score grade createdAt');
  if (!scan) return null;
  return { score: scan.score, grade: scan.grade, createdAt: scan.createdAt };
}

// GET /api/projects
async function listProjects(req, res) {
  const projects = await Project.find({ user: req.user._id }).sort({ createdAt: -1, _id: -1 });

  // One small query per project. Simple, and fine for the number of projects one user has;
  // an aggregation could do it in one query if this ever gets slow.
  const withScores = await Promise.all(
    projects.map(async (project) => ({
      ...project.toObject(),
      latestScan: await getLatestScan(project._id),
    }))
  );

  res.json({ success: true, projects: withScores });
}

// POST /api/projects
async function createProject(req, res) {
  const fields = pickProjectFields(req.body);
  // A missing name is caught by the schema's "required" rule (400 via errorHandler);
  // a duplicate name by the unique index (409).
  const project = await Project.create({ ...fields, user: req.user._id });
  res.status(201).json({ success: true, project });
}

// GET /api/projects/:id
async function getProject(req, res) {
  const project = await findMyProject(req.params.id, req.user._id);
  res.json({ success: true, project });
}

// PATCH /api/projects/:id
async function updateProject(req, res) {
  const project = await findMyProject(req.params.id, req.user._id);
  const fields = pickProjectFields(req.body);

  // set() + save() (instead of findOneAndUpdate) runs the schema validators,
  // e.g. the repoUrl pattern and the name length limit.
  project.set(fields);
  await project.save();

  res.json({ success: true, project });
}

// DELETE /api/projects/:id
async function deleteProject(req, res) {
  const project = await findMyProject(req.params.id, req.user._id);

  // Delete the scans first: if this fails, the project still exists and can be deleted again,
  // instead of leaving scans that belong to no project.
  await Scan.deleteMany({ project: project._id });
  await project.deleteOne();

  res.json({ success: true, message: 'Project deleted' });
}

module.exports = {
  findMyProject,
  listProjects,
  createProject,
  getProject,
  updateProject,
  deleteProject,
};
