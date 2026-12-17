const assert = require('node:assert/strict');
const test = require('node:test');
const { report, alerts } = require('./reports');

const now = Date.parse('2026-12-15T08:00:00Z');

test('revenue uses Vietnam local days and paid orders from the current organization', async () => {
  const db = { order: { findMany: async query => {
    assert.deepEqual(query, {
      where: {
        organizationId: 'coffee-a',
        status: 'PAID',
        createdAt: {
          gte: new Date('2026-12-12T17:00:00Z'),
          lt: new Date('2026-12-15T08:00:00Z'),
        },
      },
      select: { total: true, createdAt: true },
    });
    return [
      { total: '45000.00', createdAt: new Date('2026-12-12T17:00:00Z') },
      { total: '50000.00', createdAt: new Date('2026-12-15T07:00:00Z') },
    ];
  } } };

  const result = await report(db, 'coffee-a', 'Doanh thu 3 ngày gần nhất', now);
  assert.deepEqual(result.chart, [
    { label: '13/12', value: 45000 },
    { label: '14/12', value: 0 },
    { label: '15/12', value: 50000 },
  ]);
  assert.equal(result.unit, 'đ');
  assert.match(result.text, /2 đơn đã thanh toán, tổng 95\.000/);
});

test('comparison of today with yesterday uses the same clock time', async () => {
  const db = { order: {
    findMany: async () => [{ total: '30000.00', createdAt: new Date(now - 1000) }],
    aggregate: async ({ where }) => {
      assert.deepEqual(where, {
        organizationId: 'coffee-a',
        status: 'PAID',
        createdAt: {
          gte: new Date('2026-12-13T17:00:00Z'),
          lt: new Date('2026-12-14T08:00:00Z'),
        },
      });
      return { _count: { _all: 1 }, _sum: { total: '20000.00' } };
    },
  } };
  const result = await report(db, 'coffee-a', 'So sánh doanh thu hôm nay với hôm qua', now);
  assert.deepEqual(result.chart, [{ label: 'Kỳ trước', value: 20000 }, { label: 'Hôm nay', value: 30000 }]);
  assert.match(result.text, /\+50%/);
});

test('rankings query paid quantities and only select current organization product names', async () => {
  const db = {
    orderLine: { groupBy: async ({ where, take, _sum }) => {
      assert.equal(where.order.status, 'PAID');
      assert.equal(where.order.organizationId, 'coffee-a');
      assert.equal(where.product.organizationId, 'coffee-a');
      assert.equal(take, undefined); // Include rows tied at the display cutoff.
      assert.deepEqual(_sum, { quantity: true });
      return [{ productId: 'drink-1', _sum: { quantity: 27 } }];
    } },
    product: { findMany: async query => {
      assert.deepEqual(query, {
        where: { organizationId: 'coffee-a', id: { in: ['drink-1'] } },
        select: { id: true, name: true, isActive:true, category:{select:{isActive:true}} },
      });
      return [{ id: 'drink-1', name: 'Bạc xỉu' }];
    } },
  };
  const result = await report(db, 'coffee-a', 'Top 3 món bán chạy trong 7 ngày qua', now);
  assert.equal(result.unit, 'món');
  assert.deepEqual(result.chart, [{ label: 'Bạc xỉu', value: 27 }]);
});

test('unsupported report data returns a plain explanation without accessing the database', async () => {
  const noDatabase = {};
  assert.match((await report(noDatabase, 'coffee-a', 'Lợi nhuận tháng này?', now)).text, /hiện hỗ trợ/);
  assert.match((await report(noDatabase, 'coffee-a', 'Doanh thu 90 ngày gần đây', now)).text, /1 đến 31 ngày/);
});

test('no report or alert query can run without the current organization', async () => {
  await assert.rejects(report({}, undefined, 'Doanh thu', now), /Thiếu thông tin cửa hàng/);
  await assert.rejects(alerts({}, undefined, now), /Thiếu thông tin cửa hàng/);
});

test('alerts report scoped counts for waiting tickets and updated cancellations', async () => {
  const result = await alerts({
    kdsTicket: { count: async ({ where }) => {
      assert.deepEqual(where.order, { organizationId: 'coffee-a', status: { not: 'CANCELLED' } });
      assert.deepEqual(where.stage.in, ['TO_COOK', 'PREPARING']);
      assert.equal(where.createdAt.lt.toISOString(), '2026-12-15T07:45:00.000Z');
      return 2;
    } },
    order: { count: async ({ where }) => {
      assert.equal(where.organizationId, 'coffee-a');
      assert.equal(where.status, 'CANCELLED');
      assert.equal(where.updatedAt.gte.toISOString(), '2026-12-14T17:00:00.000Z');
      return 3;
    } },
  }, 'coffee-a', now);
  assert.deepEqual(result, [
    '2 phiếu pha chế đã chờ quá 15 phút.',
    '3 đơn đã hủy được cập nhật hôm nay.',
  ]);
});
