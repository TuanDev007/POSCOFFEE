const express = require('express');
const { verifyToken, requireAdmin } = require('../middleware/auth');
const ctrl = require('../controllers/floorsController');

const router = express.Router();
router.get('/', verifyToken, ctrl.list);
router.post('/', verifyToken, requireAdmin, ctrl.create);
router.delete('/:id', verifyToken, requireAdmin, ctrl.remove);

module.exports = router;
