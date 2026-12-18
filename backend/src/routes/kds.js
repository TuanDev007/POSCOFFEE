const router = require('express').Router();
const { PrismaClient } = require('@prisma/client');
const { verifyToken } = require('../middleware/auth');
const prisma = new PrismaClient();
const requireKitchenRole = (req, res) => {
  if (!['ADMIN', 'EMPLOYEE'].includes(req.user.role)) {
    res.status(403).json({ error: 'Chỉ nhân viên pha chế được cập nhật phiếu món' });
    return false;
  }
  return true;
};

router.get('/tickets', verifyToken, async (req, res) => {
  if (!requireKitchenRole(req, res)) return;
  try {
    const tickets = await prisma.kdsTicket.findMany({
      where: {
        servedAt: null,
        order: {
          status: {
            not: 'CANCELLED'
          },
          organizationId: req.user.organizationId
        },
        NOT: { stage: 'COMPLETED', order: { status: 'PAID' } },
      },
      include: { order: { include: { lines: { include: { product: true } }, table: true, customers: true } } },
      orderBy: { createdAt: 'asc' }
    });
    res.json(tickets);
  } catch (e) { res.status(500).json({ error: 'Đã xảy ra lỗi' }); }
});

router.get('/service-queue', verifyToken, async (req, res) => {
  if (!['ADMIN', 'WAITER', 'EMPLOYEE'].includes(req.user.role)) return res.status(403).json({ error: 'Không có quyền truy cập màn hình phục vụ' });
  try {
    const tickets = await prisma.kdsTicket.findMany({
      where: {
        stage: 'COMPLETED', servedAt: null,
        order: { organizationId: req.user.organizationId, status: { notIn: ['CANCELLED', 'PAID'] } },
      },
      include: { order: { include: { lines: { include: { product: true } }, table: true, customers: true } } },
      orderBy: { completedAt: 'asc' },
    });
    res.json(tickets);
  } catch (e) { res.status(500).json({ error: 'Không tải được danh sách món chờ phục vụ' }); }
});

router.put('/tickets/:id/served', verifyToken, async (req, res) => {
  if (!['ADMIN', 'WAITER', 'EMPLOYEE'].includes(req.user.role)) return res.status(403).json({ error: 'Không có quyền xác nhận giao món' });
  try {
    const ticket = await prisma.kdsTicket.findFirst({ where: { id: req.params.id, order: { organizationId: req.user.organizationId } } });
    if (!ticket) return res.status(404).json({ error: 'Không tìm thấy phiếu món' });
    if (ticket.stage !== 'COMPLETED') return res.status(409).json({ error: 'Pha chế chưa hoàn tất món' });
    if (!ticket.claimedAt) return res.status(409).json({ error: 'Hãy xác nhận nhận món trước khi giao khách' });
    const updated = await prisma.kdsTicket.update({
      where: { id: ticket.id }, data: { servedAt: ticket.servedAt || new Date() },
      include: { order: { include: { lines: { include: { product: true } }, table: true, customers: true } } },
    });
    req.app.get('io').to(`kds-room-${req.user.organizationId}`).emit('ticket-served', { ticketId: ticket.id, orderId: ticket.orderId, servedAt: updated.servedAt });
    res.json(updated);
  } catch (e) { res.status(500).json({ error: 'Không thể xác nhận đã giao món' }); }
});

router.put('/tickets/:id/claim', verifyToken, async (req, res) => {
  if (!['ADMIN', 'WAITER', 'EMPLOYEE'].includes(req.user.role)) return res.status(403).json({ error: 'Không có quyền nhận món' });
  try {
    const ticket = await prisma.kdsTicket.findFirst({ where: { id: req.params.id, order: { organizationId: req.user.organizationId } } });
    if (!ticket) return res.status(404).json({ error: 'Không tìm thấy phiếu món' });
    if (ticket.stage !== 'COMPLETED') return res.status(409).json({ error: 'Pha chế chưa hoàn tất món' });
    if (ticket.servedAt) return res.status(409).json({ error: 'Món đã được giao khách' });
    const updated = ticket.claimedAt ? ticket : await prisma.kdsTicket.update({ where: { id: ticket.id }, data: { claimedAt: new Date() } });
    req.app.get('io').to(`kds-room-${req.user.organizationId}`).emit('ticket-claimed', { ticketId: ticket.id, claimedAt: updated.claimedAt });
    res.json(updated);
  } catch (e) { res.status(500).json({ error: 'Không thể xác nhận đã nhận món' }); }
});

router.put('/tickets/:id/stage', verifyToken, async (req, res) => {
  if (!requireKitchenRole(req, res)) return;
  try {
    const { stage } = req.body;
    const ticket = await prisma.kdsTicket.findFirst({
      where: { id: req.params.id, order: { organizationId: req.user.organizationId } }
    });
    if (!ticket) return res.status(404).json({ error: 'Không tìm thấy phiếu pha chế' });
    
    let nextStage = stage;
    if (!nextStage) {
      nextStage = ticket.stage === 'TO_COOK' ? 'PREPARING' : 'COMPLETED';
    }
    
    const updated = await prisma.kdsTicket.update({
      where: { id: req.params.id },
      data: { stage: nextStage, completedAt: nextStage === 'COMPLETED' ? new Date() : null, claimedAt: null, servedAt: null },
      include: { order: { include: { lines: { include: { product: true } }, table: true, customers: true } } }
    });

    // Update order status:
    // If ticket is completed -> order status = READY
    // If ticket moves back (TO_COOK or PREPARING) -> order status = SENT_TO_KITCHEN
    let orderStatus = 'SENT_TO_KITCHEN';
    if (nextStage === 'COMPLETED') {
      orderStatus = 'READY';
    }
    
    await prisma.order.update({
      where: { id: updated.orderId },
      data: { status: orderStatus },
    });
    updated.order.status = orderStatus;

    const io = req.app.get('io');
    io.to(`kds-room-${req.user.organizationId}`).emit('ticket-updated', updated);
    res.json(updated);
  } catch (e) { res.status(500).json({ error: 'Đã xảy ra lỗi' }); }
});

router.put('/tickets/:ticketId/items/:lineId/done', verifyToken, async (req, res) => {
  if (!requireKitchenRole(req, res)) return;
  try {
    const ticket = await prisma.kdsTicket.findFirst({
      where: { id: req.params.ticketId, order: { organizationId: req.user.organizationId } }
    });
    if (!ticket) return res.status(404).json({ error: 'Không tìm thấy phiếu pha chế' });

    const line = await prisma.orderLine.findFirst({
      where: { id: req.params.lineId, orderId: ticket.orderId }
    });
    if (!line) return res.status(404).json({ error: 'Không tìm thấy món trong đơn' });

    const nextStatus = line.kdsStatus === 'DONE' ? 'PENDING' : 'DONE';
    
    const updatedLine = await prisma.orderLine.update({
      where: { id: req.params.lineId },
      data: { kdsStatus: nextStatus }
    });
    
    const io = req.app.get('io');
    io.to(`kds-room-${req.user.organizationId}`).emit('item-status-updated', {
      ticketId: req.params.ticketId,
      lineId: req.params.lineId,
      kdsStatus: nextStatus
    });
    res.json(updatedLine);
  } catch (e) { res.status(500).json({ error: 'Đã xảy ra lỗi' }); }
});

module.exports = router;
