const express = require('express');
const { verifyToken, requireAdmin } = require('../middleware/auth');
const { validate, rules: v } = require('../middleware/validate');
const userValidation = validate({
  name:     [v.required, v.minLength(2)],
  email:    [v.required, v.isEmail],
  password: [v.required, v.minLength(8)],
  role:     [v.required, v.isEnum('ADMIN', 'EMPLOYEE', 'WAITER')],
});
const passwordValidation = validate({
  password: [v.required, v.minLength(8)],
});
const ctrl = require('../controllers/usersController');

const router = express.Router();
router.get('/', verifyToken, requireAdmin, ctrl.list);
router.post('/', verifyToken, requireAdmin, userValidation, ctrl.create);
router.put('/:id/password', verifyToken, requireAdmin, passwordValidation, ctrl.putPassword);
router.put('/:id/archive', verifyToken, requireAdmin, ctrl.putArchive);
router.delete('/:id', verifyToken, requireAdmin, ctrl.remove);

module.exports = router;
