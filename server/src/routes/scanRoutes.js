const express = require('express');
const { protect } = require('../middleware/auth');
const { getScan } = require('../controllers/scanController');

const router = express.Router();

// Every scan route needs a logged-in user.
router.use(protect);

router.get('/:id', getScan);

module.exports = router;
