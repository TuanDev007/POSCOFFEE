const serializable = require('../models/serializable');
const { isVND } = require('../services/currency');
const { requireRule } = require('../services/couponConditions');
const { syncOrder } = require('../services/inventory');
const { quoteOrder } = require('../services/orderPricing');
function orderError(error, res) {
  if ([400, 404, 409].includes(error.status)) return res.status(error.status).json({ error: error.message });
  if (error.code === 'P2034' || error.code === 'P2025') return res.status(409).json({ error: 'Đơn vừa thay đổi. Hãy kiểm tra lại trước khi thanh toán.' });
  console.error(error);
  return res.status(500).json({ error: 'Đã xảy ra lỗi' });
}

function createController(prisma) {
  const list = async (req, res) => {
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
  };

  const create = async (req, res) => {
    try {
      const { tableId, customerId, customerIds, lines, couponCode, sessionId, studentVerified } = req.body;
      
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
      const { processedLines, subtotal, taxAmount, discountAmount, total } = await quoteOrder(prisma, { lines: finalLines, couponCode, organizationId: req.user.organizationId,
        orderId: req.params.id, customerIds: customerConnect.map(customer => customer.id), studentVerified });
      
      const order = await prisma.order.create({
        data: {
          orderNumber,
          sessionId,
          tableId,
          couponCode,
          studentVerified: studentVerified === true,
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
    } catch (e) { return orderError(e, res); }
  };

  const show = async (req, res) => {
    try {
      const order = await prisma.order.findFirst({
        where: { id: req.params.id, organizationId: req.user.organizationId },
        include: { lines: { include: { product: { include: { category: true } } } }, customers: true, table: true, kdsTicket: true, payments: true }
      });
      if (!order) return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
      res.json(order);
    } catch (e) { res.status(500).json({ error: 'Đã xảy ra lỗi' }); }
  };

  const putSendKitchen = async (req, res) => {
    try {
      const organizationId = req.user.organizationId;
      const { order, fullTicket, isNew } = await serializable(prisma, async tx => {
        const existing = await tx.order.findFirst({
          where: { id: req.params.id, organizationId },
          include: { kdsTicket: true },
        });
        requireRule(existing, 'Không tìm thấy đơn hàng.', 404);
        requireRule(!['PAID', 'CANCELLED'].includes(existing.status), 'Đơn hàng đã đóng.', 409);
        const isNew = !existing.kdsTicket;
        const order = await tx.order.update({
          where: { id: existing.id },
          data: { status: existing.status === 'READY' ? 'READY' : 'SENT_TO_KITCHEN' },
          include: { lines: { include: { product: true } }, table: true },
        });
        const ticket = existing.kdsTicket || await tx.kdsTicket.create({ data: { orderId: order.id, stage: 'TO_COOK' } });
        if (ticket.stage === 'TO_COOK') await syncOrder(tx, order.id, 'SEND', req.user.name);
        const fullTicket = await tx.kdsTicket.findUnique({
          where: { id: ticket.id },
          include: { order: { include: { lines: { include: { product: true } }, table: true, customers: true } } },
        });
        return { order, fullTicket, isNew };
      });

      const io = req.app.get('io');
      const roomName = `kds-room-${req.user.organizationId}`;
      if (isNew) {
        io.to(roomName).emit('new-order', fullTicket);
      } else {
        io.to(roomName).emit('ticket-updated', fullTicket);
      }
      res.json(order);
    } catch (e) { return orderError(e, res); }
  };

  const putPay = async (req, res) => {
    try {
      const { paymentMethod, paymentReference, payments } = req.body;
      const organizationId = req.user.organizationId;
      const openStatuses = ['DRAFT', 'SENT_TO_KITCHEN', 'READY'];
      const split = Array.isArray(payments) && payments.length > 0;
      requireRule(paymentMethod || split, 'Vui lòng cung cấp phương thức hoặc các khoản thanh toán.');
      requireRule(!split || payments.every(payment => payment && isVND(payment.amount)), 'Các khoản thanh toán phải là số nguyên đồng.');
      const order = await serializable(prisma, async tx => {
        const existingOrder = await tx.order.findFirst({
          where: { id: req.params.id, organizationId },
          include: { lines: true, customers: { select: { id: true } } }
        });
        requireRule(existingOrder, 'Không tìm thấy đơn hàng.', 404);
        requireRule(openStatuses.includes(existingOrder.status), 'Đơn hàng đã đóng.', 409);

        if (existingOrder.couponCode) {
          const quoted = await quoteOrder(tx, {
            lines: existingOrder.lines, couponCode: existingOrder.couponCode, organizationId,
            customerIds: existingOrder.customers.map(customer => customer.id),
            orderId: existingOrder.id, studentVerified: existingOrder.studentVerified, saved: true,
          });
          requireRule(quoted.total === Number(existingOrder.total) && quoted.discountAmount === Number(existingOrder.discountAmount),
            'Giá trị ưu đãi đã thay đổi. Hãy kiểm tra và lưu lại giỏ trước khi thu tiền.', 409);
        }

        const paymentRecords = split ? payments.map(payment => ({
          amount: Number(payment.amount), paymentMethod: payment.method, paymentReference: payment.reference || null
        })) : [{ amount: existingOrder.total, paymentMethod, paymentReference }];
        requireRule(paymentRecords.every(payment => ['CASH', 'CARD'].includes(payment.paymentMethod)),
          'Vui lòng chọn phương thức thanh toán hỗ trợ VND.');
        requireRule(paymentRecords.reduce((sum, payment) => sum + Number(payment.amount), 0) === Number(existingOrder.total),
          'Tổng các khoản thanh toán phải bằng tổng tiền đơn hàng.');
        const orderPaymentMethod = paymentMethod || 'SPLIT';
        const paid = await tx.order.update({
          where: { id: existingOrder.id, status: { in: openStatuses } },
          data: {
            status: 'PAID',
            paymentMethod: orderPaymentMethod,
            paymentReference: paymentReference || (orderPaymentMethod === 'SPLIT' ? 'Chia hóa đơn' : null),
            payments: { create: paymentRecords }
          },
          include: { lines: { include: { product: true } }, customers: true, table: true, payments: true }
        });
        await syncOrder(tx, paid.id, 'PAY', req.user.name);
        if (paid.tableId) await tx.table.updateMany({
          where: { id: paid.tableId, currentOrderId: paid.id }, data: { currentOrderId: null }
        });
        await tx.posSession.update({ where: { id: paid.sessionId }, data: {
          lastSaleAmount: paid.total, totalOrders: { increment: 1 }, totalRevenue: { increment: paid.total }
        } });
        return paid;
      });

      req.app.get('io')?.to(`kds-room-${organizationId}`).emit('order-paid', { orderId: order.id });
      res.json(order);
    } catch (error) {
      return orderError(error, res);
    }
  };

  const putCancel = async (req, res) => {
    try {
      const organizationId = req.user.organizationId;
      const order = await serializable(prisma, async tx => {
        const existing = await tx.order.findFirst({
          where: { id: req.params.id, organizationId },
          include: { kdsTicket: true },
        });
        requireRule(existing, 'Không tìm thấy đơn hàng.', 404);
        requireRule(existing.status !== 'PAID', 'Đơn hàng đã thanh toán.', 409);
        if (existing.status === 'CANCELLED') return existing;
        const cancelled = await tx.order.update({ where: { id: existing.id }, data: { status: 'CANCELLED' } });
        await syncOrder(tx, cancelled.id, 'CANCEL', req.user.name);
        if (existing.kdsTicket) await tx.kdsTicket.delete({ where: { id: existing.kdsTicket.id } });
        if (cancelled.tableId) await tx.table.updateMany({
          where: { id: cancelled.tableId, currentOrderId: cancelled.id }, data: { currentOrderId: null },
        });
        return cancelled;
      });

      const io = req.app.get('io');
      io.to(`kds-room-${req.user.organizationId}`).emit('order-cancelled', { orderId: order.id });

      res.json(order);
    } catch (e) { return orderError(e, res); }
  };

  const update = async (req, res) => {
    try {
      const { id } = req.params;
      const { tableId, customerId, customerIds, lines, couponCode, studentVerified } = req.body;
      
      const existingOrder = await prisma.order.findFirst({
        where: { id, organizationId: req.user.organizationId },
        include: { lines: true }
      });
      if (!existingOrder) {
        return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
      }
      if (existingOrder.status !== 'DRAFT' && existingOrder.status !== 'SENT_TO_KITCHEN' && existingOrder.status !== 'READY') {
        return res.status(400).json({ error: 'Chỉ có thể sửa đơn nháp, đơn đã gửi pha chế hoặc đơn đã sẵn sàng' });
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
      const { processedLines, subtotal, taxAmount, discountAmount, total } = await quoteOrder(prisma, { lines: finalLines, couponCode, organizationId: req.user.organizationId,
        orderId: req.params.id, customerIds: customerConnect.map(customer => customer.id), studentVerified });

      const order = await serializable(prisma, async (tx) => {
        // Delete old lines
        await tx.orderLine.deleteMany({ where: { orderId: id } });

        // Update order
        const updated = await tx.order.update({
          where: { id, status: { in: ['DRAFT', 'SENT_TO_KITCHEN', 'READY'] } },
          data: {
            tableId: tableId || null,
            couponCode: couponCode || null,
            studentVerified: studentVerified === true,
            subtotal,
            taxAmount,
            discountAmount,
            total,
            lines: { create: processedLines },
            customers: { set: customerConnect }
          },
          include: { lines: { include: { product: true } }, customers: true, table: true, payments: true }
        });

        const ticket = await tx.kdsTicket.findUnique({ where: { orderId: id } });
        if (ticket) {
          const event = { TO_COOK: 'SEND', PREPARING: 'START', COMPLETED: 'COMPLETE' }[ticket.stage];
          if (event) await syncOrder(tx, id, event, req.user.name);
        }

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
      return orderError(e, res);
    }
  };

  const postSendReceipt = async (req, res) => {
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

      const { sendReceiptEmail } = require('../services/emailService');
      await sendReceiptEmail(email, order);
      res.json({ message: `Đã gửi hóa đơn đến ${email}` });
    } catch (e) {
      console.error('Lỗi gửi email:', e);
      res.status(500).json({ error: 'Không gửi được hóa đơn. Vui lòng kiểm tra cấu hình email.' });
    }
  };

  return { list, create, show, putSendKitchen, putPay, putCancel, update, postSendReceipt };
}

module.exports = createController;
