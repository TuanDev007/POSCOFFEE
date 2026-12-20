const express = require('express');
const { verifyToken, requireAdmin, requireEmployee } = require('../middleware/auth');
const ctrl = require('../controllers/reportsController');

const router = express.Router();
router.get('/dashboard', verifyToken, requireEmployee, ctrl.getDashboard);
router.get('/export-csv', verifyToken, requireEmployee, ctrl.getExportCsv);
router.get('/export-xlsx', verifyToken, requireEmployee, ctrl.getExportXlsx);

module.exports = router;
