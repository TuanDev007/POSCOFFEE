const { isVND } = require('../utils/currency');
const router = require('express').Router();
const { PrismaClient } = require('@prisma/client');
const { verifyToken, requireEmployee } = require('../middleware/auth');
const { applyPromotions } = require('../utils/promotionEngine');
const prisma = new PrismaClient();
const { sendReceiptEmail } = require('../utils/emailService');

const calcOrder = async (lines, couponCode, organizationId) => {
  let subtotal = 0;
  let preDiscountTaxAmount = 0;
  const processedLines = [];
  const quantitiesByProduct = new Map();
  for (const line of lines) {
    const product = await prisma.product.findFirst({
      where: { id: line.productId, organizationId }
    });
    if (!product) continue;
    const lineTotal = parseFloat(product.price) * line.quantity;
    subtotal += lineTotal;
    const productTaxRate = parseFloat(product.tax || 0);
    preDiscountTaxAmount += lineTotal * (productTaxRate / 100);
    const note = typeof line.note === 'string' ? line.note.trim().slice(0, 160) || null : null;
    processedLines.push({ productId: line.productId, quantity: line.quantity, unitPrice: parseFloat(product.price), lineTotal, discount: 0, note });
    const quantity = (quantitiesByProduct.get(line.productId) ?? 0) + Number(line.quantity);
    quantitiesByProduct.set(line.productId, quantity);
  }
  const promotionLines = Array.from(quantitiesByProduct, ([productId, quantity]) => ({ productId, quantity }));
  const { totalDiscount: promoDiscount } = await applyPromotions(promotionLines, subtotal, organizationId);
  let couponDiscount = 0;
  if (couponCode) {
    const coupon = await prisma.coupon.findFirst({
      where: { code: couponCode.trim().toUpperCase(), isActive: true, organizationId }
    });
    if (coupon) {
      couponDiscount = coupon.discountType === 'PERCENTAGE' ? (subtotal * parseFloat(coupon.discountValue)) / 100 : parseFloat(coupon.discountValue);
    }
  }
  const discountAmount = Math.min(subtotal, promoDiscount + Math.round(couponDiscount));
  const afterDiscount = Math.max(0, subtotal - discountAmount);
  
  let taxAmount = 0;
  if (subtotal > 0) {
    taxAmount = Math.round(preDiscountTaxAmount * (afterDiscount / subtotal));
  }
  const total = afterDiscount + taxAmount;
  return { processedLines, subtotal, taxAmount, discountAmount, total };
};


router.get('/', verifyToken, requireEmployee, async (req, res) => {
  try {
    const { sessionId, status } = req.query;
    const where = { organizationId: req.user.organizationId };
    
    if (sessionId) {
      // Security: verify session belongs to organization
      const sess = await prisma.posSession.findFirst({
        where: { id: sessionId, organizationId: req.user.organizationId }
      });
      if (!sess) return res.status(404).json({ error: 'Không tìm thấy ca làm việc' });
      where.sessionId = sessionId;
    }
    if (status) where.status = status;
    
    const orders = await prisma.order.findMany({
      where,
      include: {
        lines: { include: { product: true } },
        customers: true,
        table: true,
        kdsTicket: true,
        payments: true,
        createdBy: { select: { name: true } }
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(orders);
  } catch (e) { res.status(500).json({ error: 'Đã xảy ra lỗi' }); }
});

router.post('/', verifyToken, requireEmployee, async (req, res) => {
  try {
    const { tableId, customerId, customerIds, lines, couponCode, sessionId } = req.body;
    
    // Verify session belongs to organization
    const session = await prisma.posSession.findFirst({
      where: { id: sessionId, organizationId: req.user.organizationId }
    });
    if (!session) return res.status(404).json({ error: 'Không tìm thấy ca làm việc hoặc bạn không có quyền truy cập' });

    // Verify table belongs to organization
    if (tableId) {
      const table = await prisma.table.findFirst({
        where: { id: tableId, organizationId: req.user.organizationId }
      });
      if (!table) return res.status(404).json({ error: 'Không tìm thấy bàn hoặc bạn không có quyền truy cập' });
    }

    let customerConnect = [];
    if (Array.isArray(customerIds)) {
      customerConnect = customerIds.map(id => ({ id }));
    } else if (Array.isArray(customerId)) {
      customerConnect = customerId.map(id => ({ id }));
    } else if (customerId) {
      customerConnect = [{ id: customerId }];
    }

    // Verify customers exist globally
    if (customerConnect.length > 0) {
      const dbCustCount = await prisma.customer.count({
        where: {
          id: { in: customerConnect.map(c => c.id) }
        }
      });
      if (dbCustCount !== customerConnect.length) {
        return res.status(404).json({ error: 'Không tìm thấy một hoặc nhiều khách hàng' });
      }
    }

    const finalLines = lines || [];
    const ts = Date.now().toString().slice(-6);
    const rand = Math.floor(Math.random() * 100).toString().padStart(2, '0');
    const orderNumber = `ORD-${ts}${rand}`;
    const { processedLines, subtotal, taxAmount, discountAmount, total } = await calcOrder(finalLines, couponCode, req.user.organizationId);
    
    const order = await prisma.order.create({
      data: {
        orderNumber,
        sessionId,
        tableId,
        couponCode,
        subtotal,
        taxAmount,
        discountAmount,
        total,
        createdById: req.user.id,
        organizationId: req.user.organizationId,
        lines: { create: processedLines },
        customers: { connect: customerConnect }
      },
      include: { lines: { include: { product: true } }, customers: true, table: true, payments: true }
    });
    if (tableId) await prisma.table.update({ where: { id: tableId }, data: { currentOrderId: order.id } });
    res.status(201).json(order);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Đã xảy ra lỗi' }); }
});

router.get('/:id', verifyToken, requireEmployee, async (req, res) => {
  try {
    const order = await prisma.order.findFirst({
      where: { id: req.params.id, organizationId: req.user.organizationId },
      include: { lines: { include: { product: { include: { category: true } } } }, customers: true, table: true, kdsTicket: true, payments: true }
    });
    if (!order) return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
    res.json(order);
  } catch (e) { res.status(500).json({ error: 'Đã xảy ra lỗi' }); }
});

router.put('/:id/send-kitchen', verifyToken, requireEmployee, async (req, res) => {
  try {
    const existing = await prisma.order.findFirst({
      where: { id: req.params.id, organizationId: req.user.organizationId }
    });
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });

    const order = await prisma.order.update({
      where: { id: req.params.id },
      data: { status: 'SENT_TO_KITCHEN' },
      include: { lines: { include: { product: true } }, table: true }
    });
    let ticket = await prisma.kdsTicket.findUnique({ where: { orderId: order.id } });
    const isNew = !ticket;
    if (isNew) ticket = await prisma.kdsTicket.create({ data: { orderId: order.id, stage: 'TO_COOK' } });

    // Fetch the full ticket details to match the GET /kds/tickets schema
    const fullTicket = await prisma.kdsTicket.findUnique({
      where: { id: ticket.id },
      include: {
        order: {
          include: {
            lines: {
              include: {
                product: true
              }
            },
            table: true,
            customers: true
          }
        }
      }
    });

    const io = req.app.get('io');
    const roomName = `kds-room-${req.user.organizationId}`;
    if (isNew) {
      io.to(roomName).emit('new-order', fullTicket);
    } else {
      io.to(roomName).emit('ticket-updated', fullTicket);
    }
    res.json(order);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Đã xảy ra lỗi' }); }
});

router.put('/:id/pay', verifyToken, requireEmployee, async (req, res) => {
  try {
    const { paymentMethod, paymentReference, payments } = req.body;
    if (!paymentMethod && (!payments || payments.length === 0)) {
      return res.status(404).json({ error: 'Vui lòng cung cấp phương thức hoặc các khoản thanh toán' });
    }

    const existingOrder = await prisma.order.findFirst({
      where: { id: req.params.id, organizationId: req.user.organizationId }
    });
    if (!existingOrder) return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });

    let paymentRecords = [];
    if (Array.isArray(payments) && payments.length > 0) {
      if (payments.some(p => !p || !isVND(p.amount))) return res.status(400).json({ error: 'Các khoản thanh toán phải là số nguyên đồng' });
      paymentRecords = payments.map(p => ({
        amount: parseFloat(p.amount),
        paymentMethod: p.method,
        paymentReference: p.reference || null
      }));
    } else {
      paymentRecords = [{
        amount: existingOrder.total,
        paymentMethod,
        paymentReference
      }];
    }

    if (paymentRecords.some(p => !['CASH', 'CARD'].includes(p.paymentMethod))) {
      return res.status(400).json({ error: 'Vui lòng chọn phương thức thanh toán hỗ trợ VND' });
    }
    if (paymentRecords.reduce((sum, p) => sum + Number(p.amount), 0) !== Number(existingOrder.total)) {
      return res.status(400).json({ error: 'Tổng các khoản thanh toán phải bằng tổng tiền đơn hàng' });
    }
    const orderPaymentMethod = paymentMethod || 'SPLIT';
    const order = await prisma.order.update({
      where: { id: req.params.id },
      data: {
        status: 'PAID',
        paymentMethod: orderPaymentMethod,
        paymentReference: paymentReference || (orderPaymentMethod === 'SPLIT' ? 'Chia hóa đơn' : null),
        payments: { create: paymentRecords }
      },
      include: { lines: { include: { product: true } }, customers: true, table: true, payments: true }
    });

    if (order.tableId) await prisma.table.update({ where: { id: order.tableId }, data: { currentOrderId: null } });
    await prisma.posSession.update({ where: { id: order.sessionId }, data: { lastSaleAmount: order.total, totalOrders: { increment: 1 }, totalRevenue: { increment: order.total } } });
    
    const io = req.app.get('io');
    io.to(`kds-room-${req.user.organizationId}`).emit('order-paid', { orderId: order.id });
    res.json(order);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Đã xảy ra lỗi' });
  }
});

router.put('/:id/cancel', verifyToken, requireEmployee, async (req, res) => {
  try {
    const existing = await prisma.order.findFirst({
      where: { id: req.params.id, organizationId: req.user.organizationId },
      include: { kdsTicket: true }
    });
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
    if (existing.status === 'READY') {
      return res.status(400).json({ error: 'Món đã sẵn sàng nên không thể hủy đơn. Vui lòng hoàn tất thanh toán.' });
    }
    
    if (existing.kdsTicket) {
      await prisma.kdsTicket.delete({ where: { id: existing.kdsTicket.id } });
    }

    const order = await prisma.order.update({ where: { id: req.params.id }, data: { status: 'CANCELLED' } });
    if (order.tableId) await prisma.table.update({ where: { id: order.tableId }, data: { currentOrderId: null } });

    const io = req.app.get('io');
    io.to(`kds-room-${req.user.organizationId}`).emit('order-cancelled', { orderId: order.id });

    res.json(order);
  } catch (e) { res.status(500).json({ error: 'Đã xảy ra lỗi' }); }
});

router.put('/:id', verifyToken, requireEmployee, async (req, res) => {
  try {
    const { id } = req.params;
    const { tableId, customerId, customerIds, lines, couponCode } = req.body;
    
    const existingOrder = await prisma.order.findFirst({
      where: { id, organizationId: req.user.organizationId },
      include: { lines: true }
    });
    if (!existingOrder) {
      return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
    }
    if (existingOrder.status !== 'DRAFT' && existingOrder.status !== 'SENT_TO_KITCHEN' && existingOrder.status !== 'READY') {
      return res.status(400).json({ error: 'Chỉ có thể sửa đơn nháp, đơn đã gửi bếp hoặc đơn đã sẵn sàng' });
    }

    // Verify table belongs to organization
    if (tableId) {
      const table = await prisma.table.findFirst({
        where: { id: tableId, organizationId: req.user.organizationId }
      });
      if (!table) return res.status(404).json({ error: 'Không tìm thấy bàn hoặc bạn không có quyền truy cập' });
    }

    let customerConnect = [];
    if (Array.isArray(customerIds)) {
      customerConnect = customerIds.map(id => ({ id }));
    } else if (Array.isArray(customerId)) {
      customerConnect = customerId.map(id => ({ id }));
    } else if (customerId) {
      customerConnect = [{ id: customerId }];
    }

    // Verify customers exist globally
    if (customerConnect.length > 0) {
      const dbCustCount = await prisma.customer.count({
        where: {
          id: { in: customerConnect.map(c => c.id) }
        }
      });
      if (dbCustCount !== customerConnect.length) {
        return res.status(404).json({ error: 'Không tìm thấy một hoặc nhiều khách hàng' });
      }
    }

    const finalLines = lines || [];
    const { processedLines, subtotal, taxAmount, discountAmount, total } = await calcOrder(finalLines, couponCode, req.user.organizationId);

    const order = await prisma.$transaction(async (tx) => {
      // Delete old lines
      await tx.orderLine.deleteMany({ where: { orderId: id } });

      // Update order
      const updated = await tx.order.update({
        where: { id },
        data: {
          tableId: tableId || null,
          couponCode: couponCode || null,
          subtotal,
          taxAmount,
          discountAmount,
          total,
          lines: { create: processedLines },
          customers: { set: customerConnect }
        },
        include: { lines: { include: { product: true } }, customers: true, table: true, payments: true }
      });

      // Update table currentOrderId
      const oldTableId = existingOrder.tableId;
      if (oldTableId !== tableId) {
        if (oldTableId) {
          await tx.table.update({ where: { id: oldTableId }, data: { currentOrderId: null } });
        }
        if (tableId) {
          await tx.table.update({ where: { id: tableId }, data: { currentOrderId: id } });
        }
      } else if (tableId) {
        await tx.table.update({ where: { id: tableId }, data: { currentOrderId: id } });
      }

      return updated;
    });

    // Check if there is an active KDS ticket for this order to notify the KDS room in real-time
    const ticket = await prisma.kdsTicket.findUnique({ where: { orderId: order.id } });
    if (ticket) {
      const fullTicket = await prisma.kdsTicket.findUnique({
        where: { id: ticket.id },
        include: {
          order: {
            include: {
              lines: {
                include: {
                  product: true
                }
              },
              table: true,
              customers: true
            }
          }
        }
      });
      const io = req.app.get('io');
      io.to(`kds-room-${req.user.organizationId}`).emit('ticket-updated', fullTicket);
    }

    res.json(order);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Đã xảy ra lỗi' });
  }
});

router.post('/:id/send-receipt', verifyToken, requireEmployee, async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Vui lòng nhập địa chỉ email' });

    const order = await prisma.order.findFirst({
      where: { id: req.params.id, organizationId: req.user.organizationId },
      include: {
        lines: { include: { product: true } },
        table: true,
        customers: true,
      },
    });
    if (!order) return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });

    await sendReceiptEmail(email, order);
    res.json({ message: `Đã gửi hóa đơn đến ${email}` });
  } catch (e) {
    console.error('Lỗi gửi email:', e);
    res.status(500).json({ error: 'Không gửi được hóa đơn. Vui lòng kiểm tra cấu hình email.' });
  }
});

module.exports = router;
