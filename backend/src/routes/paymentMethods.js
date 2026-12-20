const express = require('express');
const { verifyToken, requireAdmin } = require('../middleware/auth');
const ctrl = require('../controllers/paymentMethodsController');

const router = express.Router();
router.get('/', verifyToken, ctrl.list);
router.put('/:id', verifyToken, requireAdmin, ctrl.update);

module.exports = router;
