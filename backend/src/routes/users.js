const router = require('express').Router();
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { verifyToken, requireAdmin } = require('../middleware/auth');
const { validate, rules: v } = require('../middleware/validate');
const prisma = new PrismaClient();

const userValidation = validate({
  name:     [v.required, v.minLength(2)],
  email:    [v.required, v.isEmail],
  password: [v.required, v.minLength(8)],
  role:     [v.required, v.isEnum('ADMIN', 'EMPLOYEE', 'WAITER')],
});

const passwordValidation = validate({
  password: [v.required, v.minLength(8)],
});

router.get('/', verifyToken, requireAdmin, async (req, res) => {
  try {
    const users = await prisma.user.findMany({
      where: { organizationId: req.user.organizationId },
      select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json(users);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
  }
});

router.post('/', verifyToken, requireAdmin, userValidation, async (req, res) => {
  try {
    const { name, email, password, role } = req.body;
    const exists = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
    if (exists) return res.status(400).json({ error: 'Email này đã được đăng ký', errors: { email: 'Already in use' } });
    const hashed = await bcrypt.hash(password, 12);
    const user = await prisma.user.create({
      data: { name: name.trim(), email: email.toLowerCase().trim(), password: hashed, role, organizationId: req.user.organizationId },
    });
    res.status(201).json({ id: user.id, name: user.name, email: user.email, role: user.role });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
  }
});

router.put('/:id/password', verifyToken, requireAdmin, passwordValidation, async (req, res) => {
  try {
    // Verify user belongs to same organization
    const targetUser = await prisma.user.findFirst({
      where: { id: req.params.id, organizationId: req.user.organizationId }
    });
    if (!targetUser) return res.status(404).json({ error: 'Không tìm thấy người dùng' });

    const hashed = await bcrypt.hash(req.body.password, 12);
    await prisma.user.update({ where: { id: req.params.id }, data: { password: hashed } });
    res.json({ message: 'Đã cập nhật mật khẩu' });
  } catch (e) {
    console.error(e);
    if (e.code === 'P2025') return res.status(404).json({ error: 'Không tìm thấy người dùng' });
    res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
  }
});

router.put('/:id/archive', verifyToken, requireAdmin, async (req, res) => {
  try {
    if (req.params.id === req.user.id) {
      return res.status(400).json({ error: 'Bạn không thể lưu trữ tài khoản của chính mình' });
    }
    
    // Verify user belongs to same organization
    const targetUser = await prisma.user.findFirst({
      where: { id: req.params.id, organizationId: req.user.organizationId }
    });
    if (!targetUser) return res.status(404).json({ error: 'Không tìm thấy người dùng' });

    await prisma.user.update({ where: { id: req.params.id }, data: { isActive: false } });
    res.json({ message: 'Đã lưu trữ người dùng' });
  } catch (e) {
    console.error(e);
    if (e.code === 'P2025') return res.status(404).json({ error: 'Không tìm thấy người dùng' });
    res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
  }
});

router.delete('/:id', verifyToken, requireAdmin, async (req, res) => {
  try {
    /* Safety: can't delete yourself */
    if (req.params.id === req.user.id) {
      return res.status(400).json({ error: 'Bạn không thể xóa tài khoản của chính mình' });
    }
    
    // Verify user belongs to same organization
    const targetUser = await prisma.user.findFirst({
      where: { id: req.params.id, organizationId: req.user.organizationId }
    });
    if (!targetUser) return res.status(404).json({ error: 'Không tìm thấy người dùng' });

    await prisma.user.delete({ where: { id: req.params.id } });
    res.json({ message: 'Đã xóa người dùng' });
  } catch (e) {
    console.error(e);
    if (e.code === 'P2025') return res.status(404).json({ error: 'Không tìm thấy người dùng' });
    res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
  }
});

module.exports = router;
