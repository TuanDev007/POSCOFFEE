const express = require('express');
const { verifyToken, requireAdmin } = require('../middleware/auth');
const { validate, rules: v } = require('../middleware/validate');
const productValidation = validate({
  name:       [v.required, v.minLength(2)],
  categoryId: [v.required],
  price:      [v.required, v.isPositive],
});
const ctrl = require('../controllers/productsController');

const router = express.Router();
router.get('/', verifyToken, ctrl.list);
router.get('/frequently-together/:productId', verifyToken, ctrl.frequentlyTogether);
router.post('/', verifyToken, requireAdmin, productValidation, ctrl.create);
router.put('/:id', verifyToken, requireAdmin, ctrl.update);
router.delete('/:id', verifyToken, requireAdmin, ctrl.remove);

module.exports = router;
