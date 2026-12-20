const { randomUUID } = require('node:crypto');
const catalog = require('./starterCatalog.json');

// Only called inside signup's transaction for a newly created organization.
// Fresh IDs isolate the new business. Opening balances are not purchase receipts.
async function createStarterCatalog(tx, organizationId) {
  const categories = catalog.categories.map(category => ({ ...category, organizationId, id: randomUUID() }));
  const categoryIds = new Map(categories.map(c => [c.name, c.id]));
  await tx.productCategory.createMany({ data: categories });

  const materials = catalog.materials.map(({ stock, ...m }, index) => ({
    ...m, organizationId, id: randomUUID(), code: 'NVL-' + String(index + 1).padStart(3, '0'),
  }));
  const materialIds = new Map(materials.map(m => [m.name, m.id]));
  await tx.material.createMany({ data: materials });
  await tx.materialLot.createMany({ data: materials.map((m, i) => ({
    id: randomUUID(), organizationId, materialId: m.id, code: 'DK-' + m.code,
    qty: catalog.materials[i].stock, cost: m.cost,
  })) });

  const products = [];
  const recipes = [];
  const lines = [];
  for (const { category, recipe, ...product } of catalog.menu) {
    const productId = randomUUID();
    const recipeId = randomUUID();
    products.push({ ...product, organizationId, id: productId, categoryId: categoryIds.get(category) });
    const { lines: ingredients, ...settings } = recipe;
    recipes.push({ ...settings, organizationId, id: recipeId, productId, version: 1, actor: 'Khởi tạo' });
    for (const { name, qty } of ingredients) {
      lines.push({ recipeId, materialId: materialIds.get(name), qty });
    }
  }
  await tx.product.createMany({ data: products });
  await tx.recipe.createMany({ data: recipes });
  await tx.recipeLine.createMany({ data: lines });
}

module.exports = { createStarterCatalog };
