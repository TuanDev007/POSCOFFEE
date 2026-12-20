const serializable = require('../models/serializable');
const { syncOrder } = require('../services/inventory');
const { requireRule } = require('../services/couponConditions');
const { serviceQueueWhere } = require('../services/ai/serviceAssistant');
const prisma = require('../models/db');
const requireKitchenRole = (req, res) => {
  if (!['ADMIN', 'EMPLOYEE'].includes(req.user.role)) {
    res.status(403).json({ error: 'Chỉ nhân viên pha chế được cập nhật phiếu món' });
    return false;
  }
  return true;
};

const getTickets = async (req, res) => {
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
};

const getServiceQueue = async (req, res) => {
  if (!['ADMIN', 'WAITER', 'EMPLOYEE'].includes(req.user.role)) return res.status(403).json({ error: 'Không có quyền truy cập màn hình phục vụ' });
  try {
    const tickets = await prisma.kdsTicket.findMany({
      where: serviceQueueWhere(req.user.organizationId),
      include: { order: { include: { lines: { include: { product: true } }, table: true, customers: true } } },
      orderBy: { completedAt: 'asc' },
    });
    res.json(tickets);
  } catch (e) { res.status(500).json({ error: 'Không tải được danh sách món chờ phục vụ' }); }
};

const putTicketsServed = async (req, res) => {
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
};

const putTicketsClaim = async (req, res) => {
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
};

const putTicketsStage = async (req, res) => {
  if (!requireKitchenRole(req, res)) return;
  try {
    const updated = await serializable(prisma, async tx => {
      const ticket = await tx.kdsTicket.findFirst({
        where: { id: req.params.id, order: { organizationId: req.user.organizationId } },
        include: { order: true },
      });
      requireRule(ticket, 'Không tìm thấy phiếu pha chế.', 404);
      requireRule(ticket.order.status !== 'CANCELLED' && !ticket.servedAt, 'Phiếu pha chế đã đóng.', 409);
      const nextStage = req.body.stage || (ticket.stage === 'TO_COOK' ? 'PREPARING' : 'COMPLETED');
      requireRule(['TO_COOK', 'PREPARING', 'COMPLETED'].includes(nextStage), 'Trạng thái pha chế không hợp lệ.', 400);
      const data = nextStage === ticket.stage ? {} : {
        stage: nextStage,
        completedAt: nextStage === 'COMPLETED' ? new Date() : null,
        claimedAt: null,
      };
      await tx.kdsTicket.update({ where: { id: ticket.id }, data });
      if (ticket.order.status !== 'PAID') {
        await tx.order.update({
          where: { id: ticket.orderId },
          data: { status: nextStage === 'COMPLETED' ? 'READY' : 'SENT_TO_KITCHEN' },
        });
      }
      if (nextStage !== 'TO_COOK') {
        await syncOrder(tx, ticket.orderId, nextStage === 'PREPARING' ? 'START' : 'COMPLETE', req.user.name);
      }
      return tx.kdsTicket.findUnique({
        where: { id: ticket.id },
        include: { order: { include: { lines: { include: { product: true } }, table: true, customers: true } } },
      });
    });

    const io = req.app.get('io');
    io.to(`kds-room-${req.user.organizationId}`).emit('ticket-updated', updated);
    res.json(updated);
  } catch (e) {
    const status = e.code === 'P2034' ? 409 : e.status || 500;
    return res.status(status).json({ error: status === 500 ? 'Đã xảy ra lỗi' : e.publicMessage || e.message });
  }
};

const putTicketsItemsDone = async (req, res) => {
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
};

module.exports = { getTickets, getServiceQueue, putTicketsServed, putTicketsClaim, putTicketsStage, putTicketsItemsDone };
