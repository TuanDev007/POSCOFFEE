const express = require('express');
const { createVerifyToken, requireAdmin, requireOrderStaff } = require('../middleware/auth');
const { validate, rules: v } = require('../middleware/validate');
const couponValidation = validate({
  code:          [v.required, v.minLength(3)],
  discountType:  [v.required, v.isEnum('PERCENTAGE', 'FIXED')],
  discountValue: [v.required, v.isPositive],
});
const createController = require('../controllers/couponsController');

function createRouter(prisma) {
  const verifyToken = createVerifyToken(prisma);
  const router = express.Router();
  const ctrl = createController(prisma);
  router.get('/', verifyToken, ctrl.list);
  router.post('/', verifyToken, requireAdmin, couponValidation, ctrl.create);
  router.post('/validate', verifyToken, requireOrderStaff, ctrl.postValidate);
  router.put('/:id', verifyToken, requireAdmin, ctrl.update);
  router.delete('/:id', verifyToken, requireAdmin, ctrl.remove);
  return router;
}

module.exports = createRouter(require('../models/db'));
module.exports.createRouter = createRouter;
