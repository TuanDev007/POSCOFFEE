const test = require('node:test');
const assert = require('node:assert/strict');
const catalog = require('./starterCatalog.json');
const { createStarterCatalog } = require('./starterCatalog');

test('starter inventory is self-contained and contains only catalog information', async () => {
  assert.deepEqual(Object.keys(catalog).sort(), ['categories','materials','menu']);
  assert.doesNotMatch(JSON.stringify(catalog), /@|sk-[\w-]{12,}|password|apiKey|organizationId|orderId|supplierId/i);
  assert.equal(catalog.categories.length, 7);
  assert.equal(catalog.menu.length, 32);
  assert.equal(catalog.menu.filter(p => p.isActive).length, 31);
  assert.equal(catalog.materials.length, 53);
  const rows = {};
  const tx = Object.fromEntries(['productCategory','product','material','materialLot','recipe','recipeLine']
    .map(table => [table, { createMany: ({ data }) => { rows[table] = data; } }]));
  await createStarterCatalog(tx, 'new');
  assert.equal(rows.recipe.length, 32);
  assert.equal(rows.materialLot.length, 53);
  assert.equal(Math.round(rows.materialLot.reduce((sum,l) => sum+l.qty*l.cost,0)),30563356);
  for (const p of rows.product) {
    assert(rows.productCategory.some(c=>c.id===p.categoryId));
    const recipe = rows.recipe.find(r=>r.productId===p.id);
    const lines = rows.recipeLine.filter(l=>l.recipeId===recipe.id);
    assert(lines.length>0);
    for(const l of lines) assert(l.qty>0 && rows.materialLot.some(m=>m.materialId===l.materialId && m.qty>=l.qty));
  }
});
