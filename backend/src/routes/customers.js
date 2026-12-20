const express = require('express');
const { verifyToken, requireEmployee, requireOrderStaff } = require('../middleware/auth');
const ctrl = require('../controllers/customersController');

const router = express.Router();
router.get('/', verifyToken, requireOrderStaff, ctrl.list);
router.post('/', verifyToken, requireOrderStaff, ctrl.create);
router.put('/:id', verifyToken, requireEmployee, ctrl.update);
router.delete('/:id', verifyToken, requireEmployee, ctrl.remove);

module.exports = router;
