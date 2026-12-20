const test = require('node:test');
const assert = require('node:assert/strict');
const { operations } = require('./operations');

const org = 'cafe-a';

test('configured payment methods are restricted to enabled methods in this cafe', async () => {
  const db = { paymentMethod: { findMany: async ({ where, select }) => {
    assert.deepEqual(where, { organizationId: org, isEnabled: true });
    assert.deepEqual(select, { name: true });
    return [{ name: 'CASH' }, { name: 'CARD' }];
  } } };
  const result = await operations.paymentMethods.run(db, org);
  assert.match(result.text, /Tiền mặt/);
  assert.match(result.text, /Thẻ/);
});

test('seat search scopes active floors and tables and applies the seat count', async () => {
  const db = { table: { findMany: async ({ where, take }) => {
    assert.deepEqual(where, {
      organizationId: org, isActive: true, floor: { organizationId: org, isActive: true }, seats: { gte: 6 },
    });
    assert.equal(take, 21);
    return [{ tableNumber: 'A5', seats: 6, floor: { name: 'Tầng trệt' } }];
  } } };
  assert.match((await operations.floorLayout.run(db, org, 'ban nao co 6 cho')).text, /A5 \(6 chỗ\)/);
});

test('open sessions exclude a name if the related record belongs to another cafe', async () => {
  const db = { posSession: { findMany: async ({ where }) => {
    assert.deepEqual(where, { organizationId: org, status: 'OPEN' });
    const openedAt = new Date('2026-12-14T18:00:00Z');
    return [
      { openedAt, openedBy: { name: 'An', organizationId: org } },
      { openedAt, openedBy: { name: 'Hidden', organizationId: 'other' } },
    ];
  } } };
  const result = await operations.currentSessions.run(db, org);
  assert.match(result.text, /An/);
  assert.doesNotMatch(result.text, /Hidden/);
  assert.match(result.text, /15\/12\/26/);
});

test('kitchen shows tickets for the current cafe and exposes only order numbers', async () => {
  const db = { kdsTicket: { findMany: async ({ where, select }) => {
    assert.equal(where.order.organizationId, org);
    assert.deepEqual(where.stage.in, ['TO_COOK', 'PREPARING']);
    assert.deepEqual(select.order, { select: { orderNumber: true } });
    return [{ stage: 'PREPARING', order: { orderNumber: 'A01' }, createdAt: new Date() }];
  } } };
  assert.match((await operations.kitchen.run(db, org)).text, /A01 · Đang pha chế/);
});

test('staff directory selects names and roles only and can filter admins', async () => {
  const db = { user: { findMany: async ({ where, select }) => {
    assert.deepEqual(where, { organizationId: org, isActive: true, role: 'ADMIN' });
    assert.deepEqual(select, { name: true, role: true });
    return [{ name: 'Lan', role: 'ADMIN' }];
  } } };
  assert.match((await operations.staffDirectory.run(db, org, 'ai la quan tri vien')).text, /Lan · Quản trị viên/);
});

test('category listings count only active products in the current cafe', async () => {
  const db = { productCategory: { findMany: async ({ where, select }) => {
    assert.deepEqual(where, { organizationId: org, isActive: true });
    assert.deepEqual(select._count.select.products.where, where);
    return [{ name: 'Cà phê', _count: { products: 4 } }];
  } } };
  assert.match((await operations.categories.run(db, org)).text, /Cà phê · 4 món/);
});

test('recent paid orders honor status, list limit and cafe without fetching customer information', async () => {
  const db = { order: { findMany: async ({ where, take, select }) => {
    assert.deepEqual(where, { organizationId: org, status: 'PAID' });
    assert.equal(take, 3);
    assert.deepEqual(Object.keys(select).sort(), ['createdAt', 'orderNumber', 'status', 'total']);
    return [{ orderNumber: 'A01', total: '23000', status: 'PAID', createdAt: new Date() }];
  } } };
  const result = await operations.recentOrders.run(db, org, '3 don da thanh toan gan nhat');
  assert.match(result.text, /A01 · Đã thanh toán · 23\.000/);
});

test('lookup rejects missing tenant and reports unsupported historical periods before any query', async () => {
  await assert.rejects(operations.categories.run({}, undefined), { status: 403 });
  assert.match((await operations.paymentMethods.run({}, org, 'phuong thuc thanh toan hom qua')).text, /lịch sử/);
});
