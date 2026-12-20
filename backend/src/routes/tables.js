const express = require('express');
const { verifyToken, requireAdmin } = require('../middleware/auth');
const ctrl = require('../controllers/tablesController');

const router = express.Router();
router.get('/', verifyToken, ctrl.list);
router.post('/', verifyToken, requireAdmin, ctrl.create);
router.put('/:id', verifyToken, requireAdmin, ctrl.update);
router.delete('/:id', verifyToken, requireAdmin, ctrl.remove);

module.exports = router;
