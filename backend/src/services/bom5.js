const segmentRanges = {
  traditional: { label: 'Cà phê truyền thống', range: [25000, 35000] },
  espresso: { label: 'Cà phê máy', range: [25000, 42000] },
  signature: { label: 'Cà phê đặc biệt', range: [35000, 45000] },
  fruitTea: { label: 'Trà trái cây', range: [32000, 45000] },
  milkTea: { label: 'Trà sữa', range: [32000, 42000] },
  matcha: { label: 'Matcha', range: [39000, 49000] },
  fruit: { label: 'Sinh tố và nước ép', range: [35000, 50000] },
  pastry: { label: 'Bánh ngọt', range: [29000, 55000] },
  snack: { label: 'Món ăn nhẹ', range: [29000, 49000] },
  main: { label: 'Món chính', range: [55000, 75000] },
};

// Menu positioning assumptions in thousands of VND. The 15% floor can raise these anchors.
const menu = new Map([
  ['Cà phê sữa đá', 'traditional', 32], ['Bạc xỉu', 'traditional', 35],
  ['Americano đá', 'espresso', 29], ['Espresso', 'espresso', 25],
  ['Cappuccino', 'espresso', 36], ['Latte nóng', 'espresso', 39],
  ['Macchiato caramel', 'signature', 44], ['Cà phê sữa lạnh', 'signature', 39],
  ['Cà phê muối', 'signature', 39], ['Cà phê ủ lạnh cam sả', 'signature', 43],
  ['Sô cô la nóng', 'signature', 42],
  ['Trà vải hoa hồng', 'fruitTea', 42], ['Trà đào cam sả', 'fruitTea', 39],
  ['Trà sữa trân châu', 'milkTea', 39], ['Trà sữa Masala', 'milkTea', 32],
  ['Latte matcha', 'matcha', 46],
  ['Sinh tố bơ', 'fruit', 45], ['Sinh tố dâu tây', 'fruit', 50],
  ['Lassi xoài', 'fruit', 39], ['Nước ép cam tươi', 'fruit', 43],
  ['Sandwich rau củ', 'snack', 37], ['Sandwich nhiều tầng', 'snack', 49],
  ['Bánh mì nướng phô mai', 'snack', 36], ['Khoai tây chiên', 'snack', 35],
  ['Gà rán popcorn', 'snack', 47],
  ['Mì Ý phô mai paneer', 'main', 65], ['Mì Ý sốt bò bằm', 'main', 69],
  ['Bánh sừng bò bơ', 'pastry', 38], ['Bánh sô cô la', 'pastry', 42],
  ['Bánh phô mai quả mọng', 'pastry', 49], ['Tiramisu', 'pastry', 54],
  ['Bánh sữa Gulab Jamun', 'pastry', 33],
].map(([name, segment, price]) => [name, { segment, price: price * 1000 }]));

// Planning assumptions. Fees below are fractions of revenue after the discount.
const defaultChannels = {
  onsite: { label: 'Tại quán', packagingMultiplier: 0, serviceCost: 700, discount: 2, platform: 0, payment: 1, tax: 2 },
  takeaway: { label: 'Mang đi', packagingMultiplier: 1, serviceCost: 0, discount: 5, platform: 0, payment: 1, tax: 2 },
  delivery: { label: 'Giao qua nền tảng', packagingMultiplier: 1.5, serviceCost: 0, discount: 8, platform: 20, payment: 0, tax: 2 },
};
const target = 15;

function assumptionsFor(overhead, overrides) {
  const amount = overrides.overhead ?? overhead;
  if (!Number.isFinite(amount) || amount < 0) throw new RangeError('Chi phí vận hành phân bổ không hợp lệ.');
  const channels = Object.fromEntries(Object.entries(defaultChannels).map(([key, defaults]) => {
    const source = overrides.channels?.[key] ?? {};
    const channel = { ...defaults };
    for (const field of ['packagingMultiplier', 'serviceCost', 'discount', 'platform', 'payment', 'tax']) {
      const value = source[field] ?? defaults[field];
      if (!Number.isFinite(value) || value < 0) throw new RangeError('Giả định chi phí kênh bán không hợp lệ.');
      channel[field] = value;
    }
    if (channel.discount >= 100 || channel.platform + channel.payment + channel.tax >= 100) {
      throw new RangeError('Phí và chiết khấu của kênh bán phải để lại doanh thu dương.');
    }
    return [key, channel];
  }));
  return { overhead: amount, channels, target, lossBasis: 'bom4' };
}

const retainedShare = channel =>
  (1 - channel.discount / 100) * (1 - (channel.platform + channel.payment + channel.tax) / 100);

function profitAt(price, full, share) {
  if (!Number.isFinite(price) || price <= 0) return { profit: null, margin: null };
  const profit = price * share - full;
  return { profit, margin: 100 * profit / price };
}

function evaluateChannel(dish, price, channel, overhead) {
  const ingredientWithLoss = dish.cost / (1 - dish.lossPercent / 100);
  const packaging = dish.packaging * channel.packagingMultiplier;
  const direct = ingredientWithLoss + packaging + channel.serviceCost;
  const full = direct + overhead;
  const share = retainedShare(channel);
  const targetPrice = percent => {
    const factor = share - percent / 100;
    return factor > 0 ? Math.ceil(full / factor / 1000) * 1000 : null;
  };
  return {
    ingredientWithLoss, packaging, direct, full, breakEven: Math.ceil(full / share),
    p15: targetPrice(15), p20: targetPrice(20), p25: targetPrice(25),
    ...profitAt(price, full, share),
  };
}

function statusFor(row, directTarget) {
  if (!row.active) return ['inactive', 'Món đang ngừng bán.'];
  if (row.cost == null) return ['missing', 'Thiếu công thức hiện hành hoặc đơn giá nguyên liệu.'];
  if (!row.segment) return ['belowTarget', 'Chưa có phân khúc giá nội bộ cho món này.'];
  if (directTarget == null) return ['loss', 'Kịch bản phí hiện tại không đạt biên 15% cho bán trực tiếp.'];
  if (row.price < row.channels.takeaway.breakEven || row.price < row.channels.onsite.breakEven) {
    return ['loss', 'Giá hiện tại dưới mức hòa vốn tại quán hoặc mang đi.'];
  }
  if (row.suggested > row.range[1] || row.cost / row.price >= 0.5) {
    return ['highCost', 'Giá vốn cao so với giá niêm yết hoặc giá đạt biên 15% vượt khoảng giá của nhóm.'];
  }
  if (row.price < directTarget) return ['belowTarget', 'Giá hiện tại chưa đạt biên 15% khi bán trực tiếp.'];
  if (row.suggested < row.price) return ['reduce', 'Có thể giảm giá và vẫn đạt biên 15% trên cả hai kênh trực tiếp.'];
  if (row.suggested > row.price) return ['increase', 'Giá đề xuất theo phân khúc menu và chi phí bán trực tiếp.'];
  return ['keep', 'Giá hiện tại phù hợp với khoảng giá và biên mục tiêu.'];
}

function report(data, overrides = {}) {
  const bom = data.bom4;
  const assumptions = assumptionsFor(bom.overhead, overrides);
  // Only a standard BOM represents the base product price.
  const standard = new Map(bom.dishes.filter(d => !d.variant).map(d => [d.productId, d]));
  const dishes = data.products.map(product => {
    const dish = standard.get(product.id);
    const guide = menu.get(product.name);
    const segment = guide && segmentRanges[guide.segment];
    const price = Number(product.price);
    const knownCost = dish && Number.isFinite(dish.cost) && dish.cost > 0
      && Number.isFinite(dish.packaging) && dish.packaging >= 0
      && Number.isFinite(dish.lossPercent) && dish.lossPercent >= 0 && dish.lossPercent < 100;
    const channels = knownCost ? Object.fromEntries(Object.entries(assumptions.channels)
      .map(([key, channel]) => [key, evaluateChannel(dish, price, channel, assumptions.overhead)])) : null;
    const directTarget = channels?.onsite.p15 && channels?.takeaway.p15
      ? Math.max(channels.onsite.p15, channels.takeaway.p15)
      : null;
    const row = {
      productId: product.id, name: product.name, active: product.isActive, price,
      cost: knownCost ? dish.cost : null,
      segment: segment?.label ?? null, range: segment ? [...segment.range] : null,
      suggested: !product.isActive || !guide ? price : directTarget && Math.max(guide.price, directTarget, segment.range[0]),
      channels,
    };
    if (!knownCost) row.suggested = null;
    for (const [key, channel] of Object.entries(channels ?? {})) {
      const scenario = profitAt(row.suggested, channel.full, retainedShare(assumptions.channels[key]));
      channel.suggestedMargin = scenario.margin;
      channel.suggestedProfit = scenario.profit;
    }
    const [status, reason] = statusFor(row, directTarget);
    return { ...row, status, reason };
  });
  const segments = Object.fromEntries(Object.entries(segmentRanges)
    .map(([key, { label, range }]) => [key, { label, range: [...range] }]));
  return { dishes, assumptions, segments };
}

module.exports = { report };
