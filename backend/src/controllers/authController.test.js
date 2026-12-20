const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');

test('production registration requires setup token and admits exactly one concurrent first owner', {
  skip: process.env.RUN_AUTH_DB_TESTS !== '1',
}, async t => {
  const url = new URL(process.env.DATABASE_URL);
  assert.equal(url.hostname, '127.0.0.1');
  const db = new PrismaClient();
  const original = { ...process.env };
  const schema = 'auth_test_' + randomUUID().replaceAll('-', '');
  let prisma;
  await db.$executeRawUnsafe('CREATE SCHEMA ' + schema);
  t.after(async () => {
    await prisma?.$disconnect();
    process.env = original;
    await db.$executeRawUnsafe('DROP SCHEMA ' + schema + ' CASCADE');
    await db.$disconnect();
  });
  url.searchParams.set('schema', schema);
  Object.assign(process.env, {
    DATABASE_URL: url.href, NODE_ENV: 'production', ALLOW_SIGNUP: 'first', POS_STARTER_CATALOG: '1',
    ...Object.fromEntries(['JWT_SECRET','JWT_REFRESH_SECRET','AI_MASTER_KEY','ADMIN_SETUP_TOKEN']
      .map(key => [key, randomBytes(32).toString('hex')]))
  });
  require('node:child_process').execFileSync(process.execPath, [require.resolve('prisma'), 'db', 'push', '--skip-generate'], {
    cwd: require('node:path').resolve(__dirname, '../..'), stdio: 'pipe', timeout: 30000
  });
  prisma = require('../models/db');
  assert.equal((await prisma.$queryRawUnsafe('SELECT current_schema() AS name'))[0].name, schema);
  const controller = require('./authController');
  await prisma.organization.create({ data:{ name:'Migration placeholder' } });
  async function signup(setupToken) {
    let result;
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      cookie(name, token, options) { assert(options.secure); },
      json(body) { result = { code: this.statusCode, body }; }
    };
    await controller.signup({ body: { name: 'Owner', businessName: 'Test',
      password: randomUUID(), email: randomUUID()+'@example.invalid', setupToken } }, res);
    return result;
  }
  const rejection = await signup(undefined);
  assert.equal(rejection.code, 403);
  assert.equal(rejection.body.setupTokenRequired, true);
  assert.equal(await prisma.organization.count(), 1);
  assert.equal(await prisma.user.count(), 0);
  const results = await Promise.all([signup(process.env.ADMIN_SETUP_TOKEN), signup(process.env.ADMIN_SETUP_TOKEN)]);
  assert.deepEqual(results.map(r=>r.code).sort(), [201,403]);
  assert.equal(await prisma.organization.count(), 2);
  assert.equal(await prisma.user.count(), 1);
  assert.equal(await prisma.product.count(), 32);
  const success = results.find(x=>x.code===201).body;
  const { verifyToken } = require('../middleware/auth');
  const req = { headers: { authorization: 'Bearer '+success.accessToken }, method:'GET' };
  const res = { status(code) { this.code=code; return this; }, json() {}, set() {} };
  let authenticated = false;
  await verifyToken(req,res,()=>{ authenticated = true; });
  assert(authenticated);
  await prisma.user.update({ where: { id:success.user.id }, data:{ role:'EMPLOYEE' } });
  await verifyToken(req,res,()=>{});
  assert.equal(req.user.role, 'EMPLOYEE');
  const other = await prisma.organization.create({ data: { name: 'Other' } });
  await prisma.user.update({ where: { id:success.user.id }, data:{ organizationId:other.id } });
  authenticated = false;
  await verifyToken(req,res,()=>{ authenticated = true; });
  assert.equal(res.code,401);
  assert.equal(authenticated,false);
  await prisma.user.update({ where: { id:success.user.id }, data:{ isActive:false, organizationId:success.user.organizationId } });
  assert.equal((await signup(process.env.ADMIN_SETUP_TOKEN)).code,403);
  authenticated = false;
  await verifyToken(req,res,()=>{ authenticated = true; });
  assert.equal(res.code,401);
  assert.equal(authenticated,false);
});
