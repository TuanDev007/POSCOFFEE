const express = require('express');
const { createVerifyToken, requireEmployee, requireOrderStaff } = require('../middleware/auth');
const createController = require('../controllers/ordersController');

function createRouter(prisma) {
  const verifyToken = createVerifyToken(prisma);
  const router = express.Router();
  const ctrl = createController(prisma);
  router.get('/', verifyToken, requireOrderStaff, ctrl.list);
  router.post('/', verifyToken, requireOrderStaff, ctrl.create);
  router.get('/:id', verifyToken, requireOrderStaff, ctrl.show);
  router.put('/:id/send-kitchen', verifyToken, requireOrderStaff, ctrl.putSendKitchen);
  router.put('/:id/pay', verifyToken, requireOrderStaff, ctrl.putPay);
  router.put('/:id/cancel', verifyToken, requireEmployee, ctrl.putCancel);
  router.put('/:id', verifyToken, requireOrderStaff, ctrl.update);
  router.post('/:id/send-receipt', verifyToken, requireOrderStaff, ctrl.postSendReceipt);
  return router;
}

module.exports = createRouter(require('../models/db'));
module.exports.createRouter = createRouter;
