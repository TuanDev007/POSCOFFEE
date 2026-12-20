const { normalizeConditions, validateComboProducts, validateCouponValue } = require('../services/couponConditions');
const { quoteOrder, customerIdsOf } = require('../services/orderPricing');

function createController(prisma) {
  const list = async (req, res) => {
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
  };

  const create = async (req, res) => {
    try {
      const { code, discountType, discountValue } = req.body;
      const conditions = normalizeConditions(req.body.conditions);
      const amount = validateCouponValue(discountType, discountValue, conditions);
      await validateComboProducts(prisma, req.user.organizationId, conditions);
      const existing = await prisma.coupon.findFirst({
        where: { code: code.trim().toUpperCase(), organizationId: req.user.organizationId }
      });
      if (existing) return res.status(400).json({ error: 'Mã giảm giá đã tồn tại', errors: { code: 'Code already in use' } });
      const coupon = await prisma.coupon.create({
        data: {
          code: code.trim().toUpperCase(),
          discountType,
          discountValue: amount,
          conditions,
          organizationId: req.user.organizationId
        },
      });
      res.status(201).json(coupon);
    } catch (e) {
      if (e.status === 400) return res.status(400).json({ error: e.message });
      console.error(e);
      res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
    }
  };

  const postValidate = async (req, res) => {
    try {
      const { code, lines, orderId, studentVerified } = req.body;
      if (typeof code !== 'string' || !code.trim()) return res.status(400).json({ error: 'Vui lòng nhập mã giảm giá' });
      const coupon = await prisma.coupon.findFirst({
        where: { code: code.trim().toUpperCase(), isActive: true, organizationId: req.user.organizationId }
      });
      if (!coupon) return res.status(404).json({ error: 'Mã giảm giá không hợp lệ hoặc đã hết hạn' });
      if (lines === undefined) {
        if (Object.keys(coupon.conditions || {}).length) return res.status(400).json({ error: 'Mã này cần kiểm tra giỏ hàng và điều kiện áp dụng.' });
        return res.json(coupon);
      }
      let openOrderId;
      if (typeof orderId === 'string') {
        const openOrder = await prisma.order.findFirst({ where: {
          id: orderId, organizationId: req.user.organizationId, status: { in: ['DRAFT', 'SENT_TO_KITCHEN', 'READY'] }
        }, select: { id: true } });
        openOrderId = openOrder?.id;
      }
      const { couponDiscount, discountAmount } = await quoteOrder(prisma, {
        lines, couponCode: code, organizationId: req.user.organizationId,
        orderId: openOrderId, studentVerified, customerIds: customerIdsOf(req.body),
      });
      res.json({ ...coupon, couponDiscount, discountAmount });
    } catch (e) {
      if ([400, 404].includes(e.status)) return res.status(e.status).json({ error: e.message });
      console.error(e);
      res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
    }
  };

  const update = async (req, res) => {
    try {
      const { isActive, discountValue } = req.body;
      const existing = await prisma.coupon.findFirst({
        where: { id: req.params.id, organizationId: req.user.organizationId }
      });
      if (!existing) return res.status(404).json({ error: 'Không tìm thấy mã giảm giá' });

      const conditions = req.body.conditions === undefined ? existing.conditions : normalizeConditions(req.body.conditions);
      const amount = validateCouponValue(existing.discountType, discountValue ?? existing.discountValue, conditions || {});
      if (req.body.conditions !== undefined) await validateComboProducts(prisma, req.user.organizationId, conditions);
      const coupon = await prisma.coupon.update({
        where: { id: req.params.id },
        data: { isActive, discountValue: amount, conditions },
      });
      res.json(coupon);
    } catch (e) {
      if (e.status === 400) return res.status(400).json({ error: e.message });
      console.error(e);
      if (e.code === 'P2025') return res.status(404).json({ error: 'Không tìm thấy mã giảm giá' });
      res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
    }
  };

  const remove = async (req, res) => {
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
  };

  return { list, create, postValidate, update, remove };
}

module.exports = createController;
