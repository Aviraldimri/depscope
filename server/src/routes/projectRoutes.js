const express = require('express');
const { protect } = require('../middleware/auth');
const {
  listProjects,
  createProject,
  getProject,
  updateProject,
  deleteProject,
} = require('../controllers/projectController');
const { createScan, listScans } = require('../controllers/scanController');

const router = express.Router();

// Every project route needs a logged-in user.
router.use(protect);

router.get('/', listProjects);
router.post('/', createProject);
router.get('/:id', getProject);
router.patch('/:id', updateProject);
router.delete('/:id', deleteProject);

// Scans live under their project: /api/projects/:id/scans
router.post('/:id/scans', createScan);
router.get('/:id/scans', listScans);

module.exports = router;
