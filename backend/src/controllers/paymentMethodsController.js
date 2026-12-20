const prisma = require('../models/db');

const list = async (req, res) => {
  try {
    const methods = await prisma.paymentMethod.findMany({
      where: { organizationId: req.user.organizationId }
    });
    res.json(methods);
  } catch (e) { res.status(500).json({ error: 'Đã xảy ra lỗi' }); }
};

const update = async (req, res) => {
  try {
    const { isEnabled, upiId } = req.body;
    const existing = await prisma.paymentMethod.findFirst({
      where: { id: req.params.id, organizationId: req.user.organizationId }
    });
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy phương thức thanh toán' });

    if (existing.name === 'UPI' && isEnabled) return res.status(400).json({ error: 'UPI không hỗ trợ VND' });
    const method = await prisma.paymentMethod.update({
      where: { id: req.params.id },
      data: { isEnabled, upiId }
    });
    res.json(method);
  } catch (e) { res.status(500).json({ error: 'Đã xảy ra lỗi' }); }
};

module.exports = { list, update };
