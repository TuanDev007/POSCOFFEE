const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { createVerifyToken, requireAdmin, requireOrderStaff } = require('../middleware/auth');
const createController = require('../controllers/aiController');

function createRouter(db, invoke) {
  const router = express.Router();
  const ctrl = createController(db, invoke);
  router.use(createVerifyToken(db), requireOrderStaff, rateLimit({ windowMs: 60000, limit: 40, keyGenerator: req => req.user.id,
    message: { error: 'Vui lòng đợi một phút rồi thử lại.' } }));
  router.post('/ask', express.json({ limit: '5mb' }));
  router.use(express.json({ limit: '12kb' }), ctrl.loadSettings);
  router.get('/usage', requireAdmin, ctrl.getUsage);
  router.get('/settings', requireAdmin, ctrl.getSettings);
  router.get('/history', requireAdmin, ctrl.getHistory);
  router.delete('/history', requireAdmin, ctrl.deleteHistory);
  router.post('/bom4-preview', requireAdmin, ctrl.previewMarket);
  router.post('/actions', requireAdmin, ctrl.postActions);
  router.post('/products', requireAdmin, ctrl.postProducts);
  router.put('/settings', requireAdmin, ctrl.save);
  router.delete('/settings', requireAdmin, ctrl.save);
  router.get('/alerts', requireAdmin, ctrl.getAlerts);
  router.post('/test', requireAdmin, ctrl.run);
  router.post('/ask', ctrl.run);
  router.use(ctrl.handleError);
  return router;
}

module.exports = createRouter(require('../models/db'));
module.exports.createRouter = createRouter;
