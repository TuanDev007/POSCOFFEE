const assert = require('node:assert/strict');
const test = require('node:test');
const bcrypt = require('bcryptjs');
const { parse, preview, execute } = require('./staffFloorActions');

test('staff preparation drops inline passwords and creates employees only with a hashed password', async () => {
  const { kind, args } = parse('tạo tài khoản nhân viên Nguyễn An email An@example.com mật khẩu fake-pass-101');
  assert.equal(kind, 'staffCreate');
  assert.deepEqual(args, { name: 'Nguyễn An', email: 'An@example.com' });
  const draft = await preview({}, 'cafe', kind, args);
  assert.equal(draft.fields.find(field => field.name === 'password').value, '');
  const password = 'fake-pass-101';
  const db = { user: {
    findUnique: async () => null,
    create: async ({ data }) => {
      assert.equal(data.organizationId, 'cafe');
      assert.equal(data.role, 'EMPLOYEE');
      assert.equal(data.email, 'an@example.com');
      assert.ok(await bcrypt.compare(password, data.password));
      return { name: data.name };
    },
  } };
  const result = await execute(db, 'cafe', kind, { ...args, password, role: 'ADMIN' });
  assert.doesNotMatch(result.text, /fake-pass/);
  assert.match(result.text, /Nguyễn An/);
});

test('table preview picks the requested active floor and confirms within the cafe', async () => {
  const { kind, args } = parse('thêm bàn T9 ở tầng trệt 4 chỗ');
  assert.equal(kind, 'tableCreate');
  const db = {
    floor: {
      findMany: async ({ where }) => {
        assert.deepEqual(where, { organizationId: 'cafe', isActive: true });
        return [{ id: 'ground', name: 'Tầng trệt' }];
      },
      findFirst: async ({ where }) => where.id === 'ground' && where.organizationId === 'cafe' && where.isActive
        ? { name: 'Tầng trệt' } : null,
    },
    table: {
      findFirst: async () => null,
      findMany: async () => [{x:0,y:0,shape:'rectangle_h'}],
      create: async ({ data }) => {
        assert.deepEqual(data, { tableNumber: 'T9', seats: 4, floorId: 'ground', organizationId: 'cafe', x:3, y:0 });
        return data;
      },
    },
  };
  const draft = await preview(db, 'cafe', kind, args);
  const values = Object.fromEntries(draft.fields.map(field => [field.name, field.value]));
  assert.deepEqual(values, { tableNumber: 'T9', floorId: 'ground', seats: 4 });
  await assert.rejects(execute(db, 'cafe', kind, { ...values, floorId: 'foreign' }), { status: 400 });
  assert.match((await execute(db, 'cafe', kind, values)).text, /T9.*Tầng trệt/);
});

test('floor action keeps names and rejects a duplicate scoped to the cafe', async () => {
  const { kind, args } = parse('thêm tầng Sân vườn');
  assert.equal(kind, 'floorCreate');
  assert.equal(args.name, 'Sân vườn');
  const db = { floor: { findFirst: async ({ where }) => {
    assert.equal(where.organizationId, 'cafe');
    assert.equal(where.name.equals, 'Sân vườn');
    return { id: 'floor' };
  } } };
  await assert.rejects(execute(db, 'cafe', kind, args), { status: 409 });
  assert.equal(parse('Cho tôi xem bàn còn trống'), null);
});
