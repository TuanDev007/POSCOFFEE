const jwt = require('jsonwebtoken');
const prisma = require('../models/db');

// Use the router's client so that authentication observes the same transaction.
const createVerifyToken = db => async (req, res, next) => {
  const raw = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (!raw) return res.status(401).json({ error: 'Vui lòng đăng nhập' });
  let decoded;
  try {
    decoded = jwt.verify(raw, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (!decoded || typeof decoded.id !== 'string' || !decoded.organizationId) throw new Error('Invalid token');
  } catch {
    return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn' });
  }
  const user = await db.user.findUnique({
    where: { id: decoded.id },
    select: { id: true, organizationId: true, role: true, name: true, email: true, isActive: true }
  });
  if (!user?.isActive || user.organizationId !== decoded.organizationId) {
    return res.status(401).json({ error: 'Phiên đăng nhập không còn hợp lệ' });
  }
  req.user = user;
  res.set('Cache-Control', 'no-store');
  next();
};
const verifyToken = createVerifyToken(prisma);

const requireAdmin = (req, res, next) => {
  if (req.user?.role !== 'ADMIN') return res.status(403).json({ error: 'Cần quyền quản trị viên' });
  next();
};

const requireEmployee = (req, res, next) => {
  if (!['ADMIN','EMPLOYEE'].includes(req.user?.role)) return res.status(403).json({ error: 'Bạn không có quyền truy cập' });
  next();
};

const requireOrderStaff = (req, res, next) => {
  if (!['ADMIN', 'EMPLOYEE', 'WAITER'].includes(req.user?.role)) return res.status(403).json({ error: 'Bạn không có quyền truy cập' });
  next();
};

module.exports = { createVerifyToken, verifyToken, requireAdmin, requireEmployee, requireOrderStaff };
