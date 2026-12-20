const router = require('express').Router();
const ctrl = require('../controllers/authController');
const rateLimit = require('express-rate-limit');
const { validate, rules: v } = require('../middleware/validate');

const production = process.env.NODE_ENV === 'production';
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: production ? 15 : 50,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Bạn đã thử đăng nhập quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.' }
});
const signupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: production ? 5 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Bạn đã thử đăng ký quá nhiều lần. Vui lòng thử lại sau.' }
});

// Browsers include Origin on cross-site POSTs, including cookie-based refresh/logout.
function verifyOrigin(req, res, next) {
  const origin = req.get('Origin');
  if (production && origin && origin !== (process.env.FRONTEND_URL || '').replace(/\/$/, '')) {
    return res.status(403).json({ error: 'Nguồn yêu cầu không hợp lệ.' });
  }
  next();
}

const signupValidation = validate({
  name:         [v.required, v.minLength(2)],
  email:        [v.required, v.isEmail],
  password:     [v.required, v.minLength(8)],
  businessName: [v.required, v.minLength(2)],
});

const loginValidation = validate({
  email:    [v.required, v.isEmail],
  password: [v.required],
});

router.use(verifyOrigin);
router.post('/signup', signupLimiter, signupValidation, ctrl.signup);
router.post('/login', loginLimiter, loginValidation, ctrl.login);
router.post('/refresh', ctrl.refresh);
router.post('/logout', ctrl.logout);

module.exports = router;
