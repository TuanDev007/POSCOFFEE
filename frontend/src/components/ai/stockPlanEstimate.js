function decimal(value) {
  if (value == null || !['number', 'string'].includes(typeof value) || String(value).trim() === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function amount(defaultValue, field, values) {
  return decimal(field && Object.hasOwn(values, field) ? values[field] : defaultValue);
}

function estimate(lines, price, qtyKey, costKey) {
  let cost = 0;
  for (const line of lines) {
    const quantity = line[qtyKey];
    if (quantity === 0) continue;
    if (quantity == null || line[costKey] == null) return null;
    cost += quantity * line[costKey];
  }
  if (!Number.isFinite(cost)) return null;
  const profit = price == null ? null : price - cost;
  return { cost, profit, margin: price > 0 ? 100 * profit / price : null };
}

export function stockPlanEstimate(group, values) {
  const lines = group.lines.map(line => ({
    ...line,
    qtyBefore: decimal(line.qtyBefore),
    qtyAfter: amount(line.qtyAfter, line.qtyField, values),
    costBefore: decimal(line.costBefore),
    costAfter: amount(line.costAfter, line.costField, values),
  }));
  const price = decimal(group.price);
  return {
    lines,
    before: estimate(lines, price, 'qtyBefore', 'costBefore'),
    after: estimate(lines, price, 'qtyAfter', 'costAfter'),
  };
}
