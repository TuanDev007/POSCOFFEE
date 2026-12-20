const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../models/db');
const { signupMode, setupTokenMatches, refreshCookieOptions } = require('../config/production');
const signupClosed = 'Đăng ký cơ sở mới đã đóng. Vui lòng liên hệ quản trị viên.';

const generateTokens = (user) => {
  const accessToken = jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name, organizationId: user.organizationId },
    process.env.JWT_SECRET,
    { expiresIn: '15m' }
  );
  const refreshToken = jwt.sign(
    { id: user.id },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: '7d' }
  );
  return { accessToken, refreshToken };
};

const setRefreshCookie = (res, token) => {
  res.cookie('refreshToken', token, {
    ...refreshCookieOptions(),
    maxAge:   7 * 24 * 60 * 60 * 1000,
  });
};

exports.signup = async (req, res) => {
  try {
    const { name, email, password, businessName, setupToken } = req.body || {};
    if (![name, email, password, businessName].every(value => typeof value === 'string' && value.trim())) {
      return res.status(400).json({ error: 'Vui lòng điền đầy đủ thông tin, bao gồm tên cơ sở' });
    }
    if (password.length < 8) return res.status(400).json({ error: 'Mật khẩu phải có ít nhất 8 ký tự' });
    if (Buffer.byteLength(password, 'utf8') > 72) return res.status(400).json({ error: 'Mật khẩu tối đa 72 byte UTF-8.' });
    const mode = signupMode();
    // The multi-tenant migration creates a placeholder organization even on an empty DB.
    // Count all accounts, including archived ones, so archiving never reopens signup.
    if (mode === 'closed' || (mode === 'first' && await prisma.user.count() > 0)) {
      return res.status(403).json({ error: signupClosed });
    }
    if (mode === 'first' && process.env.NODE_ENV === 'production' && !setupTokenMatches(setupToken)) {
      return res.status(403).json({ error: 'Cần mã thiết lập quản trị viên từ máy chủ.', setupTokenRequired: true });
    }
    const normalizedEmail = email.toLowerCase().trim();
    const exists = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (exists) return res.status(400).json({ error: 'Email này đã được đăng ký' });
    
    const hashed = await bcrypt.hash(password, 12);
    
    const { user, org } = await prisma.$transaction(async (tx) => {
      if (mode === 'first') {
        // Serialize first-organization registration even when multiple API processes run.
        await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(21402811, 831)`;
        if (await tx.user.count() > 0) {
          throw Object.assign(new Error(signupClosed), { code: 'SIGNUP_CLOSED' });
        }
      }
      // 1. Create Organization
      const newOrg = await tx.organization.create({
        data: { name: businessName.trim() }
      });
      
      // 2. Create User
      const newUser = await tx.user.create({
        data: {
          name: name.trim(),
          email: normalizedEmail,
          password: hashed,
          role: 'ADMIN',
          organizationId: newOrg.id
        }
      });
      
      // 3. Create default payment methods
      await tx.paymentMethod.createMany({
        data: [
          { name: 'CASH', isEnabled: true, organizationId: newOrg.id },
          { name: 'CARD', isEnabled: true, organizationId: newOrg.id },
          { name: 'UPI', isEnabled: false, upiId: '', organizationId: newOrg.id }
        ]
      });
      
      if (process.env.POS_STARTER_CATALOG === '1') {
        await require('../services/starterCatalog').createStarterCatalog(tx, newOrg.id);
      }
      return { user: newUser, org: newOrg };
    }, { timeout: 15000, isolationLevel: 'ReadCommitted' });

    const { accessToken, refreshToken } = generateTokens(user);
    setRefreshCookie(res, refreshToken);
    res.status(201).json({
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId,
        organizationName: org.name
      }
    });
  } catch (e) {
    if (e.code === 'SIGNUP_CLOSED') return res.status(403).json({ error: signupClosed });
    if (e.code === 'P2002') return res.status(400).json({ error: 'Email này đã được đăng ký' });
    console.error('Signup error:', e.code || e.name);
    res.status(500).json({ error: 'Đã xảy ra lỗi' });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) return res.status(400).json({ error: 'Vui lòng nhập email và mật khẩu' });
    const normalizedEmail = email.toLowerCase().trim();
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: { organization: true }
    });
    if (!user || !await bcrypt.compare(password, user.password))
      return res.status(401).json({ error: 'Email hoặc mật khẩu không đúng' });
    if (!user.isActive) return res.status(403).json({ error: 'Tài khoản đã bị vô hiệu hóa' });
    const { accessToken, refreshToken } = generateTokens(user);
    setRefreshCookie(res, refreshToken);
    res.json({
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId,
        organizationName: user.organization?.name
      }
    });
  } catch (e) { console.error('Login error:', e.code || e.name); res.status(500).json({ error: 'Đã xảy ra lỗi' }); }
};

exports.refresh = async (req, res) => {
  try {
    const token = req.cookies.refreshToken;
    if (!token) return res.status(401).json({ error: 'Thiếu mã gia hạn phiên đăng nhập' });
    const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET, { algorithms: ['HS256'] });
    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
      include: { organization: true }
    });
    if (!user || !user.isActive) return res.status(401).json({ error: 'Ca làm việc không hợp lệ' });
    const { accessToken, refreshToken } = generateTokens(user);
    setRefreshCookie(res, refreshToken);
    res.json({ accessToken });
  } catch { res.status(401).json({ error: 'Không thể gia hạn phiên đăng nhập' }); }
};

exports.logout = (req, res) => {
  res.clearCookie('refreshToken', refreshCookieOptions());
  res.json({ message: 'Đã đăng xuất' });
};
