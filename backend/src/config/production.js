const { timingSafeEqual } = require('node:crypto');

function signupMode(env = process.env) {
  return env.ALLOW_SIGNUP || (env.NODE_ENV === 'production' ? 'first' : 'open');
}

function validateProductionEnv(env = process.env) {
  const failures = [];
  const mode = signupMode(env);
  if (!['open', 'closed', 'first'].includes(mode)) failures.push('ALLOW_SIGNUP');
  if (env.AUTH_COOKIE_SAMESITE && !['strict', 'lax', 'none'].includes(env.AUTH_COOKIE_SAMESITE)) {
    failures.push('AUTH_COOKIE_SAMESITE');
  }
  if (env.NODE_ENV === 'production') {
    try {
      const url = new URL(env.FRONTEND_URL);
      if (url.protocol !== 'https:' || ![url.origin, url.origin + '/'].includes(env.FRONTEND_URL)) {
        failures.push('FRONTEND_URL');
      }
    } catch { failures.push('FRONTEND_URL'); }

    try {
      const url = new URL(env.DATABASE_URL);
      if (!['postgresql:', 'postgres:'].includes(url.protocol) || !url.hostname || !url.username ||
          !url.password || url.pathname.length < 2) failures.push('DATABASE_URL');
    } catch { failures.push('DATABASE_URL'); }

    const keys = ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'AI_MASTER_KEY'];
    if (mode === 'first') keys.push('ADMIN_SETUP_TOKEN');
    for (const key of keys) {
      if (!/^[a-f0-9]{64}$/i.test(env[key] || '')) failures.push(key);
    }
    if (new Set(keys.map(key => String(env[key] || '').toLowerCase())).size !== keys.length) {
      failures.push('Các khóa bí mật phải khác nhau');
    }
  }
  if (failures.length) {
    // Never include configuration values in startup errors.
    throw new Error('Cấu hình máy chủ không hợp lệ. Kiểm tra: ' + failures.join(', '));
  }
}

function setupTokenMatches(token, env = process.env) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token) ||
      !/^[a-f0-9]{64}$/i.test(env.ADMIN_SETUP_TOKEN || '')) return false;
  return timingSafeEqual(Buffer.from(token, 'hex'), Buffer.from(env.ADMIN_SETUP_TOKEN, 'hex'));
}

function refreshCookieOptions(env = process.env) {
  const production = env.NODE_ENV === 'production';
  return { httpOnly: true, sameSite: production ? (env.AUTH_COOKIE_SAMESITE || 'lax') : 'strict',
    secure: production };
}

module.exports = { signupMode, validateProductionEnv, setupTokenMatches, refreshCookieOptions };
