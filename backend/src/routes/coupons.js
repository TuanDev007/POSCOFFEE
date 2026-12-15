const { isVND } = require('../utils/currency');
const router = require('express').Router();
const { PrismaClient } = require('@prisma/client');
const { verifyToken, requireAdmin } = require('../middleware/auth');
const { validate, rules: v } = require('../middleware/validate');
const prisma = new PrismaClient();

const couponValidation = validate({
  code:          [v.required, v.minLength(3)],
  discountType:  [v.required, v.isEnum('PERCENTAGE', 'FIXED')],
  discountValue: [v.required, v.isPositive],
});

router.get('/', verifyToken, async (req, res) => {
  try {
    const coupons = await prisma.coupon.findMany({
      where: { organizationId: req.user.organizationId },
      orderBy: { createdAt: 'desc' }
    });
    res.json(coupons);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
  }
});

router.post('/', verifyToken, requireAdmin, couponValidation, async (req, res) => {
  try {
    const { code, discountType, discountValue } = req.body;
    if (discountType === 'FIXED' && !isVND(discountValue)) return res.status(400).json({ error: 'Mức giảm cố định phải là số nguyên đồng' });
    const existing = await prisma.coupon.findFirst({
      where: { code: code.trim().toUpperCase(), organizationId: req.user.organizationId }
    });
    if (existing) return res.status(400).json({ error: 'Mã giảm giá đã tồn tại', errors: { code: 'Code already in use' } });
    const coupon = await prisma.coupon.create({
      data: {
        code: code.trim().toUpperCase(),
        discountType,
        discountValue: parseFloat(discountValue),
        organizationId: req.user.organizationId
      },
    });
    res.status(201).json(coupon);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
  }
});

router.post('/validate', verifyToken, async (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ error: 'Vui lòng nhập mã giảm giá' });
    const coupon = await prisma.coupon.findFirst({
      where: { code: code.trim().toUpperCase(), isActive: true, organizationId: req.user.organizationId }
    });
    if (!coupon) return res.status(404).json({ error: 'Mã giảm giá không hợp lệ hoặc đã hết hạn' });
    res.json(coupon);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
  }
});

router.put('/:id', verifyToken, requireAdmin, async (req, res) => {
  try {
    const { isActive, discountValue } = req.body;
    const existing = await prisma.coupon.findFirst({
      where: { id: req.params.id, organizationId: req.user.organizationId }
    });
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy mã giảm giá' });

    if (existing.discountType === 'FIXED' && discountValue !== undefined && !isVND(discountValue)) return res.status(400).json({ error: 'Mức giảm cố định phải là số nguyên đồng' });
    const coupon = await prisma.coupon.update({
      where: { id: req.params.id },
      data: { isActive, discountValue: discountValue ? parseFloat(discountValue) : undefined },
    });
    res.json(coupon);
  } catch (e) {
    console.error(e);
    if (e.code === 'P2025') return res.status(404).json({ error: 'Không tìm thấy mã giảm giá' });
    res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
  }
});

router.delete('/:id', verifyToken, requireAdmin, async (req, res) => {
  try {
    const existing = await prisma.coupon.findFirst({
      where: { id: req.params.id, organizationId: req.user.organizationId }
    });
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy mã giảm giá' });

    await prisma.coupon.delete({ where: { id: req.params.id } });
    res.json({ message: 'Đã xóa mã giảm giá' });
  } catch (e) {
    console.error(e);
    if (e.code === 'P2025') return res.status(404).json({ error: 'Không tìm thấy mã giảm giá' });
    res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
  }
});

module.exports = router;
