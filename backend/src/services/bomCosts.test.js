const assert = require('node:assert/strict');
const test = require('node:test');
const { report } = require('./bomCosts');

const source = () => ({
  materials: [
    { id: 'milk', name: 'Milk', unit: 'ml', cost: 20, available: 1000, allergens: 'Sữa' },
    { id: 'base', name: 'Base', unit: 'ml', cost: 12, suggested: 158, available: 1000 },
    { id: 'cream', name: 'Cream', unit: 'ml', cost: 15, suggested: 8, available: 100 },
  ],
  products: [{ id: 'coffee', name: 'Coffee', price: 10000, isActive: true }],
  suppliers: [{ id: 'vendor-a', name: 'Supplier A' }, { id: 'vendor-b', name: 'Supplier B' }],
  recipes: [
    { id: 'base', active: true, materialId: 'base', lines: [{ materialId: 'milk', qty: .7 }], batchYield: 100, lossPercent: 20 },
    { id: 'cream', active: true, materialId: 'cream', lines: [{ materialId: 'base', qty: 2 }, { materialId: 'milk', qty: .5 }] },
    { id: 'coffee', active: true, productId: 'coffee', variant: 'Large', lines: [{ materialId: 'cream', qty: 200 }], cost: 3000, targetPercent: 25 },
  ],
  sales: [{ productId: 'coffee', variant: 'Large', qty: 5 }],
  movements: [
    { materialId: 'milk', kind: 'IN', date: '2026-12-19T00:00:00.000Z', supplierId: 'vendor-a', qty: 100, cost: 22 },
    { materialId: 'milk', kind: 'IN', date: '2026-12-17T00:00:00.000Z', supplierId: 'vendor-b', qty: 100, cost: 20 },
    { materialId: 'milk', kind: 'IN', date: '2026-12-16T00:00:00.000Z', supplierId: 'vendor-a', qty: 100, cost: 19 },
    { materialId: 'milk', kind: 'COUNT', date: '2026-12-19T04:00:00.000Z', qty: 10, cost: 25 },
  ],
});

test('price trend and comparison use normalized receipts and latest price per supplier', () => {
  const milk = report(source()).priceHistory.find(x => x.materialId === 'milk');
  assert.equal(milk.changePercent, 10);
  assert.deepEqual(milk.points.map(row => row.cost), [22, 20, 19]);
  assert.deepEqual(milk.suppliers.map(row => [row.name, row.cost]), [['Supplier B', 20], ['Supplier A', 22]]);
});

test('separates replacement and book costs and propagates allergens through nested recipes', () => {
  const data = report(source());
  const [dish] = data.dishes;
  assert.equal(dish.productionCost, 7600);
  assert.equal(dish.currentCost, 3000);
  assert.deepEqual(dish.allergens, ['Sữa']);
  assert.equal(dish.costPercent, 30);
  assert.equal(dish.soldQty, 5);
  assert.equal(dish.suggestedPrice, 12000);
  assert.equal(dish.overTarget, true);
  assert.deepEqual(data.production[0], {
    recipeId: 'base', materialId: 'base', name: 'Base', unit: 'ml', batchYield: 100, lossPercent: 20,
    netYield: 80, batches: 2, plannedQty: 160, maxBatches: 17, allergens: ['Sữa'],
    lines: [{ materialId: 'milk', qty: .7 }],
  });
});

test('a stale recipe cycle cannot report an invented replacement cost', () => {
  const data = source();
  data.recipes[0].lines = [{ materialId: 'cream', qty: 1 }];
  const result = report(data);
  assert.equal(result.tree.base.complete, false);
  assert.equal(result.tree.cream.complete, false);
  assert.equal(result.dishes[0].productionCost, null);
});
