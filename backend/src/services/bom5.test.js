const { test } = require('node:test');
const assert = require('node:assert/strict');
const { report } = require('./bom5');

function menu() {
  return {
    products: [{ id: 'coffee', name: 'Americano đá', price: 42000, isActive: true }],
    bom4: {
      overhead: 34300000 / 3000,
      dishes: [{
        productId: 'coffee', variant: '', cost: 7548, newCost: 4000,
        packaging: 1640, lossPercent: 3,
      }],
    },
  };
}

test('prices Americano from saved BOM cost and preserves the live snapshot', () => {
  const data = menu();
  const original = structuredClone(data);
  const { dishes: [row] } = report(data);
  assert.equal(row.cost, 7548);
  assert.equal(row.price, 42000);
  assert.equal(row.suggested, 29000);
  assert.equal(row.status, 'reduce');
  assert.equal(row.channels.onsite.packaging, 0);
  assert.equal(row.channels.takeaway.packaging, 1640);
  assert.equal(row.channels.delivery.packaging, 2460);
  assert(row.channels.delivery.breakEven > row.channels.takeaway.breakEven);
  assert(row.channels.onsite.suggestedMargin >= 15);
  assert(row.channels.takeaway.suggestedMargin >= 15);
  assert(row.channels.delivery.suggestedMargin < 15);
  assert.deepEqual(data, original);
});

test('derives margin on list price and rounds each price floor upward', () => {
  const { dishes: [row] } = report(menu());
  const { takeaway } = row.channels;
  const retained = 0.95 * 0.97;
  const expectedProfit = row.price * retained - takeaway.full;
  assert(Math.abs(takeaway.profit - expectedProfit) < 0.000001);
  assert(Math.abs(takeaway.margin - expectedProfit / row.price * 100) < 0.000001);
  for (const percent of [15, 20, 25]) {
    const price = takeaway['p' + percent];
    assert.equal(price % 1000, 0);
    assert((price * retained - takeaway.full) / price >= percent / 100);
    const lower = price - 1000;
    assert((lower * retained - takeaway.full) / lower < percent / 100);
  }
});

test('reviews missing BOM, inactive, loss-making and above-segment products', () => {
  const data = menu();
  data.products.push(
    { id: 'missing', name: 'Món chưa có BOM', price: 36000, isActive: true },
    { id: 'variant', name: 'Chỉ có BOM XL', price: 45000, isActive: true },
    { id: 'off', name: 'Bánh sữa Gulab Jamun', price: 24000, isActive: false },
    { id: 'masala', name: 'Trà sữa Masala', price: 18000, isActive: true },
    { id: 'berry', name: 'Sinh tố dâu tây', price: 50000, isActive: true },
  );
  data.bom4.dishes.push(
    { productId: 'variant', variant: 'XL', cost: 5000, packaging: 1640, lossPercent: 2 },
    { productId: 'off', variant: '', cost: 18000, packaging: 2200, lossPercent: 2 },
    { productId: 'masala', variant: '', cost: 8806, packaging: 2200, lossPercent: 3 },
    { productId: 'berry', variant: '', cost: 30800, packaging: 1640, lossPercent: 3 },
  );
  const { dishes: [, missing, variant, inactive, loss, berry] } = report(data);
  assert.equal(missing.status, 'missing');
  assert.equal(missing.suggested, null);
  assert.equal(variant.status, 'missing');
  assert.equal(inactive.status, 'inactive');
  assert.equal(inactive.suggested, 24000);
  assert.equal(loss.status, 'loss');
  assert(loss.suggested > loss.price);
  assert.equal(berry.status, 'highCost');
  assert(berry.suggested > berry.range[1]);
});

test('supports channel scenarios and marks unreachable margin targets', () => {
  const { dishes: [row] } = report(menu(), {
    overhead: 9000,
    channels: { delivery: { platform: 80 } },
  });
  assert.equal(row.channels.delivery.p25, null);
  assert(Number.isFinite(row.channels.delivery.breakEven));
  assert(row.channels.takeaway.full < 21000);
  assert.throws(() => report(menu(), { channels: { onsite: { discount: 100 } } }), RangeError);
});
