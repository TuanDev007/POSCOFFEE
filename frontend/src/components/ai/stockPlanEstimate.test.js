import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stockPlanEstimate } from './stockPlanEstimate.js';

const group = {
  price: 40000,
  lines: [
    { name: 'Sữa', qtyBefore: 150, qtyAfter: 125, costBefore: 20, costAfter: 20, qtyField: 'milkQty', costField: 'milkCost' },
    { name: 'Cà phê', qtyBefore: 18, qtyAfter: 18, costBefore: 300, costAfter: 300 },
  ],
};

test('recipe estimate combines quantity edits and edits from the material group', () => {
  const result = stockPlanEstimate(group, { milkQty: '100', milkCost: '26' });
  assert.deepEqual(result.before, { cost: 8400, profit: 31600, margin: 79 });
  assert.deepEqual(result.after, { cost: 8000, profit: 32000, margin: 80 });
  assert.equal(result.lines[0].qtyAfter, 100);
});

test('a blank editable price is missing, while a removed material consumes nothing', () => {
  assert.equal(stockPlanEstimate(group, { milkCost: '' }).after, null);
  const removed = { ...group, lines: [{ qtyBefore: 18, costBefore: 300, qtyAfter: 0, costAfter: null }] };
  assert.equal(stockPlanEstimate(removed, {}).after.cost, 0);
});
