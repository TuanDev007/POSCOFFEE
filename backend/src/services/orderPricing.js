const { applyPromotions } = require('./promotionEngine');
const { calculateDiscount, requireRule } = require('./couponConditions');

function customerIdsOf({ customerIds, customerId }) {
  return Array.isArray(customerIds) ? customerIds
    : Array.isArray(customerId) ? customerId : customerId ? [customerId] : [];
}

async function quoteOrder(db, { lines = [], couponCode, organizationId,
  customerIds = [], orderId, studentVerified, saved = false }) {
  requireRule(Array.isArray(lines) && lines.length <= 500 && lines.every(line =>
    typeof line?.productId === 'string' && Number.isSafeInteger(line.quantity) && line.quantity > 0 && line.quantity <= 10000),
  'Giỏ hàng có món hoặc số lượng không hợp lệ.');
  let coupon;
  if (couponCode) {
    requireRule(typeof couponCode === 'string', 'Mã giảm giá không hợp lệ.');
    coupon = await db.coupon.findFirst({
      where: { code: couponCode.trim().toUpperCase(), isActive: true, organizationId }
    });
    requireRule(coupon, 'Mã giảm giá không hợp lệ hoặc đã hết hạn.', 404);
  }
  const products = new Map();
  if (lines.length) {
    const data = await db.product.findMany({
      where: { id: { in: [...new Set(lines.map(line => line.productId))] }, organizationId },
      select: { id: true, tax: true, price: true }
    });
    for (const product of data) products.set(product.id, product);
  }
  let subtotal = 0;
  let taxBeforeDiscount = 0;
  const processedLines = [];
  const quantities = new Map();
  for (const line of lines) {
    const product = products.get(line.productId);
    requireRule(product, 'Không tìm thấy món trong thực đơn của quán.',404);
    const unitPrice = Number(saved ? line.unitPrice : product.price);
    const lineTotal = unitPrice * line.quantity;
    subtotal += lineTotal;
    taxBeforeDiscount += lineTotal * Number(product.tax || 0) / 100;
    const note = typeof line.note === 'string' ? line.note.trim().slice(0, 160) || null : null;
    processedLines.push({ productId: line.productId, quantity: line.quantity, unitPrice, lineTotal, discount: 0, note });
    quantities.set(line.productId, (quantities.get(line.productId) || 0) + line.quantity);
  }
  const grouped = Array.from(quantities, ([productId, quantity]) => ({ productId, quantity }));
  const { totalDiscount: promoDiscount } = await applyPromotions(grouped, subtotal, organizationId, db);
  const { couponDiscount, discountAmount } = await calculateDiscount({
    db, coupon, lines: grouped, subtotal, promoDiscount, organizationId, orderId, customerIds, studentVerified
  });
  const afterDiscount = subtotal - discountAmount;
  const taxAmount = subtotal > 0 ? Math.round(taxBeforeDiscount * afterDiscount / subtotal) : 0;
  return { coupon, couponDiscount, processedLines, subtotal, taxAmount, discountAmount, total: afterDiscount + taxAmount };
}

module.exports = { customerIdsOf, quoteOrder };
