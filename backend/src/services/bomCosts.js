const round = value => Math.round(value * 1e6) / 1e6;
const splitAllergens = material => (material?.allergens || '').split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
const index = rows => new Map(rows.map(row => [row.id, row]));

function priceReports(materials, suppliers, movements) {
  const byMaterial = new Map();
  for (const movement of movements) {
    if (movement.kind !== 'IN' || movement.qty <= 0 || !Number.isFinite(movement.cost)) continue;
    if (!byMaterial.has(movement.materialId)) byMaterial.set(movement.materialId, []);
    byMaterial.get(movement.materialId).push({
      date: movement.date, cost: movement.cost, qty: movement.qty, supplierId: movement.supplierId,
    });
  }
  return materials.map(material => {
    const points = (byMaterial.get(material.id) || []).sort((a, b) => b.date.localeCompare(a.date));
    const latestBySupplier = new Map();
    for (const point of points) {
      if (!point.supplierId || latestBySupplier.has(point.supplierId)) continue;
      latestBySupplier.set(point.supplierId, {
        ...point, name: suppliers.get(point.supplierId)?.name || 'Nhà cung cấp chưa xác định',
      });
    }
    const [latest, previous] = points;
    return {
      materialId: material.id, name: material.name, unit: material.unit, points, allergens: material.allergens,
      changePercent: previous?.cost > 0 ? round(100 * (latest.cost - previous.cost) / previous.cost) : null,
      suppliers: [...latestBySupplier.values()].sort((a, b) => a.cost - b.cost),
    };
  });
}

function report({ materials, recipes, products, sales, suppliers, movements }) {
  const materialById = index(materials);
  const productById = index(products);
  const active = recipes.filter(recipe => recipe.active);
  const prepByMaterial = new Map(active.filter(r => r.materialId).map(r => [r.materialId, r]));
  const salesByVariant = new Map(sales.map(row => [JSON.stringify([row.productId, row.variant || '']), row.qty]));
  const memo = new Map();

  // Each tree node represents one base unit. Size the read model per input,
  // retaining shared branches and avoiding recursive inflation of the response.
  function trace(materialId, ancestors) {
    const material = materialById.get(materialId);
    if (!material || ancestors.has(materialId)) return null;
    if (memo.has(materialId)) return memo.get(materialId);
    const recipe = prepByMaterial.get(materialId);
    const node = {
      materialId, name: material.name, unit: material.unit, cost: material.cost,
      productionCost: material.cost, allergens: splitAllergens(material), complete: true,
      lines: [],
    };
    if (recipe) {
      const next = new Set(ancestors).add(materialId);
      const components = recipe.lines.map(line => ({ qty: line.qty, child: trace(line.materialId, next) }));
      node.complete = components.every(line => line.child?.complete);
      node.productionCost = node.complete
        ? round(components.reduce((sum, line) => sum + line.qty * line.child.productionCost, 0))
        : null;
      node.allergens = [...new Set([...node.allergens, ...components.flatMap(line => line.child?.allergens || [])])];
      node.lines = recipe.lines.map(({ materialId: id, qty }) => ({ materialId: id, qty }));
    }
    memo.set(materialId, node);
    return node;
  }

  for (const material of materials) trace(material.id, new Set());
  const tree = Object.fromEntries(memo);

  const dishes = active.filter(r => productById.get(r.productId)?.isActive).map(recipe => {
    const product = productById.get(recipe.productId);
    const currentCost = recipe.cost;
    const costPercent = product.price > 0 ? currentCost / product.price * 100 : null;
    const targetPercent = recipe.targetPercent ?? null;
    const complete = recipe.lines.every(line => tree[line.materialId]?.complete);
    const direct = recipe.lines.map(line => ({ materialId: line.materialId, qty: line.qty }));
    return {
      recipeId: recipe.id, productId: product.id, name: product.name, variant: recipe.variant, price: product.price,
      currentCost, available: recipe.available, targetPercent, costPercent,
      productionCost: complete ? round(direct.reduce((sum, line) => sum + tree[line.materialId].productionCost * line.qty, 0)) : null,
      suggestedPrice: targetPercent > 0 ? Math.ceil(currentCost * 100 / targetPercent) : null,
      overTarget: targetPercent != null && costPercent != null && costPercent > targetPercent,
      soldQty: salesByVariant.get(JSON.stringify([recipe.productId, recipe.variant || ''])) || 0,
      allergens: [...new Set(direct.flatMap(line => tree[line.materialId]?.allergens || []))],
      inputs: direct,
    };
  });
  const production = active.filter(r => materialById.has(r.materialId)).map(recipe => {
    const material = materialById.get(recipe.materialId);
    const batchYield = recipe.batchYield ?? 1;
    const lossPercent = recipe.lossPercent ?? 0;
    const netYield = round(batchYield * (1 - lossPercent / 100));
    const batches = netYield > 0 ? Math.ceil((material.suggested || 0) / netYield) : 0;
    const maxBatches = netYield > 0
      ? Math.min(...recipe.lines.map(line =>
        Math.floor((materialById.get(line.materialId)?.available || 0) / (line.qty * netYield) + 1e-9)))
      : 0;
    return {
      recipeId: recipe.id, materialId: material.id, name: material.name, unit: material.unit,
      batchYield, lossPercent, netYield, batches, plannedQty: round(Math.min(batches, maxBatches) * netYield), maxBatches,
      allergens: tree[material.id].allergens, lines: tree[material.id].lines,
    };
  });
  return { asOf: Date.now(), priceHistory: priceReports(materials, index(suppliers), movements), dishes, production, tree };
}

module.exports = { report };
