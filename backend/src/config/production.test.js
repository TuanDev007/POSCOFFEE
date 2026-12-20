const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { signupMode, validateProductionEnv, setupTokenMatches, refreshCookieOptions } = require('./production');

function configuration() {
  return {
    NODE_ENV: 'production',
    FRONTEND_URL: 'https://coffee.example',
    DATABASE_URL: 'postgresql://postgres:example@db:5432/cafe_pos',
    ...Object.fromEntries(['JWT_SECRET','JWT_REFRESH_SECRET','AI_MASTER_KEY','ADMIN_SETUP_TOKEN']
      .map(key => [key, randomBytes(32).toString('hex')]))
  };
}

test('production requires valid origins and separate keys, never prints their values', () => {
  const env = configuration();
  assert.doesNotThrow(() => validateProductionEnv(env));
  assert.throws(() => validateProductionEnv({ ...env, FRONTEND_URL: 'http://coffee.example' }), /FRONTEND_URL/);
  assert.throws(() => validateProductionEnv({ ...env, FRONTEND_URL: 'https://coffee.example/path' }), /FRONTEND_URL/);
  assert.throws(() => validateProductionEnv({ ...env, DATABASE_URL: 'file:///data' }), /DATABASE_URL/);
  assert.throws(() => validateProductionEnv({ ...env, ADMIN_SETUP_TOKEN: '' }), /ADMIN_SETUP_TOKEN/);
  const secret = 'very-secret-value';
  assert.throws(() => validateProductionEnv({ ...env, JWT_SECRET: secret }), err =>
    err.message.includes('JWT_SECRET') && !err.message.includes(secret));
  assert.throws(() => validateProductionEnv({ ...env, JWT_REFRESH_SECRET: env.JWT_SECRET }));
});

test('signup defaults and production cookie security', () => {
  const env = configuration();
  assert.equal(signupMode(env), 'first');
  assert.equal(signupMode({ NODE_ENV: 'development' }), 'open');
  assert.equal(signupMode({ ...env, ALLOW_SIGNUP: 'closed' }), 'closed');
  assert.doesNotThrow(() => validateProductionEnv({ ...env, ALLOW_SIGNUP: 'open', ADMIN_SETUP_TOKEN: '' }));
  assert.throws(() => validateProductionEnv({ ...env, ALLOW_SIGNUP: 'anything' }));
  assert(setupTokenMatches(env.ADMIN_SETUP_TOKEN, env));
  assert(!setupTokenMatches('b'.repeat(64), env));
  assert(!setupTokenMatches({}, env));
  assert.deepEqual(refreshCookieOptions(env), { httpOnly: true, secure: true, sameSite: 'lax' });
  assert.equal(refreshCookieOptions({ ...env, AUTH_COOKIE_SAMESITE: 'none' }).sameSite, 'none');
  assert.deepEqual(refreshCookieOptions({}), { httpOnly: true, secure: false, sameSite: 'strict' });
});
