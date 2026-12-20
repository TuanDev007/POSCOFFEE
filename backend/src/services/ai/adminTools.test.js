const test = require('node:test');
const assert = require('node:assert/strict');
const { tools, runTool } = require('./adminTools');

const now = Date.parse('2026-12-17T04:00:00Z');
const shop = 'shop-a';
function lookup(topic, period, extra = {}) {
  return { function: { name: 'lookup_shop', arguments: JSON.stringify({ topic, period, ...extra }) } };
}

test('30-day comparison and the previous calendar period read scoped paid orders', async () => {
  const currentFrom = new Date('2026-11-17T17:00:00Z');
  const previousFrom = new Date('2026-10-18T17:00:00Z');
  const previousTo = new Date('2026-11-17T04:00:00Z');
  const queried = [];
  const db = {
    order: {
      findMany: async ({ where }) => {
        assert.equal(where.organizationId, shop);
        assert.equal(where.status, 'PAID');
        queried.push(where.createdAt);
        return where.createdAt.gte.getTime() === currentFrom.getTime()
          ? [{ total: '300000', createdAt: currentFrom }] : [{ total: '200000', createdAt: previousFrom }];
      },
      aggregate: async ({ where }) => {
        assert.equal(where.organizationId, shop);
        assert.equal(where.status, 'PAID');
        assert.deepEqual(where.createdAt, { gte: previousFrom, lt: previousTo });
        return { _sum: { total: '200000' }, _count: { _all: 2 } };
      },
    },
  };
  const comparison = await runTool(db, shop, lookup('revenueComparison', 'thirtyDays'), '', [], now);
  assert.deepEqual(comparison.chart, [
    { label: 'Kỳ trước', value: 200000 }, { label: '30 ngày gần nhất', value: 300000 },
  ]);
  assert.match(comparison.text, /\+50%/);
  const previous = await runTool(db, shop, lookup('revenue', 'previousThirtyDays'), '', [], now);
  assert.match(previous.text, /Kỳ 30 ngày trước kỳ gần nhất/);
  assert.deepEqual(queried, [
    { gte: currentFrom, lt: new Date(now) }, { gte: previousFrom, lt: previousTo },
  ]);
});

test('least sold reads active tenant items and counts zero sales while excluding unrelated items', async () => {
  const activeScope = { organizationId: shop, isActive: true, category: { organizationId: shop, isActive: true } };
  const products = [
    { id: 'p1', name: 'Trà' }, { id: 'p2', name: 'Cà phê' }, { id: 'p3', name: 'Bánh' },
    { id: 'p4', name: 'Nước cam' }, { id: 'p5', name: 'Ca cao' }, { id: 'p6', name: 'Sữa chua' },
  ];
  const db = {
    product: { findMany: async ({ where }) => {
      assert.deepEqual(where, activeScope);
      return products;
    } },
    orderLine: { groupBy: async ({ where }) => {
      assert.deepEqual(where.product, activeScope);
      assert.equal(where.order.organizationId, shop);
      assert.equal(where.order.status, 'PAID');
      return [
        { productId: 'p1', _sum: { quantity: 12 } },
        { productId: 'p2', _sum: { quantity: 1 } },
        { productId: 'p5', _sum: { quantity: 4 } },
      ];
    } },
  };
  const answer = await runTool(db, shop, lookup('leastPopular', 'thirtyDays'), '', [], now);
  assert.deepEqual(answer.chart.map(item => item.value), [0, 0, 0, 1, 4]);
  assert.ok(answer.chart.every(item => item.label !== 'Trà'));
});

test('model tool arguments cannot supply tenant ID, arbitrary tools or periods', async () => {
  assert.equal(tools[0].function.name, 'lookup_shop');
  for (const invalid of [
    lookup('revenue', 'today', { organizationId: 'other' }),
    lookup('deleteOrders', 'today'), lookup('revenue', '300years'),
    { function: { name: 'lookup_shop', arguments: '[1,2]' } },
  ]) assert.match((await runTool({}, shop, invalid)).text, /chưa hợp lệ/);
});
