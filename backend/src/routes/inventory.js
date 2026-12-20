const express = require('express');
const { verifyToken, requireOrderStaff, requireAdmin } = require('../middleware/auth');
const ctrl = require('../controllers/inventoryController');

const router = express.Router();
router.use(verifyToken, ctrl.loadUser, requireOrderStaff);
router.get('/availability', ctrl.getAvailability);
router.post('/check', ctrl.postCheck);
router.get('/report', requireAdmin, ctrl.getReport);
router.get('/', requireAdmin, ctrl.list);
router.get('/invoice-file/:id', requireAdmin, require('../services/bomInvoices').file);
router.post('/pricing/preview',requireAdmin,ctrl.previewPrices);
router.post('/pricing/confirm',requireAdmin,ctrl.confirmPrices);
router.post('/:action', requireAdmin, ctrl.postAction);
router.use(ctrl.handleError);

module.exports = router;
