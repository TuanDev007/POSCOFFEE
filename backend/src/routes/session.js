const express = require('express');
const { verifyToken, requireEmployee, requireOrderStaff } = require('../middleware/auth');
const ctrl = require('../controllers/sessionController');

const router = express.Router();
router.get('/current', verifyToken, ctrl.getCurrent);
router.post('/open', verifyToken, requireOrderStaff, ctrl.postOpen);
router.post('/close', verifyToken, requireEmployee, ctrl.postClose);
router.get('/draft-count', verifyToken, ctrl.getDraftCount);

module.exports = router;
