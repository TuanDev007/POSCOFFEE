const { isVND } = require('./currency');

const fields = new Set(['studentOnly', 'firstOrderOnly', 'startTime', 'endTime', 'combo', 'minQuantity', 'minSubtotal', 'maxDiscountPercent']);
const timePattern = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
function requireRule(valid, message, status = 400) {
  if (!valid) throw Object.assign(new Error(message), { status, publicMessage: message });
}

function normalizeConditions(input = {}) {
  requireRule(input && typeof input === 'object' && !Array.isArray(input) &&
    Object.keys(input).every(key => fields.has(key)), 'Điều kiện mã giảm giá không hợp lệ.');
  const normalized = {};
  for (const field of ['studentOnly', 'firstOrderOnly']) {
    if (input[field] === undefined) continue;
    requireRule(typeof input[field] === 'boolean', 'Điều kiện đối tượng phải là giá trị bật hoặc tắt.');
    if (input[field]) normalized[field] = true;
  }
  const { startTime, endTime, combo, minQuantity, minSubtotal, maxDiscountPercent } = input;
  if (startTime !== undefined || endTime !== undefined) {
    requireRule(typeof startTime === 'string' && typeof endTime === 'string' &&
      timePattern.test(startTime) && timePattern.test(endTime) && startTime !== endTime,
    'Cần giờ bắt đầu và kết thúc khác nhau theo định dạng HH:mm.');
    Object.assign(normalized, { startTime, endTime });
  }
  if (combo !== undefined) {
    requireRule(Array.isArray(combo) && combo.length <= 20 && combo.every(item =>
      typeof item?.productId === 'string' && item.productId.trim() && item.productId.length <= 100 &&
      Number.isSafeInteger(item.quantity) && item.quantity > 0 && item.quantity <= 1000),
    'Combo cần có mã món và số lượng nguyên dương.');
    requireRule(new Set(combo.map(item => item.productId)).size === combo.length, 'Mỗi món chỉ được chọn một lần trong combo.');
    if (combo.length) normalized.combo = combo.map(({ productId, quantity }) => ({ productId, quantity }));
  }
  if (minQuantity !== undefined) {
    requireRule(Number.isSafeInteger(minQuantity) && minQuantity > 0 && minQuantity <= 1000, 'Số món tối thiểu cần là số nguyên từ 1 đến 1.000.');
    normalized.minQuantity = minQuantity;
  }
  if (minSubtotal !== undefined) {
    requireRule(isVND(minSubtotal) && Number(minSubtotal) < 1e11, 'Tạm tính tối thiểu phải là số nguyên đồng hợp lệ.');
    if (Number(minSubtotal)) normalized.minSubtotal = Number(minSubtotal);
  }
  if (maxDiscountPercent !== undefined) {
    requireRule(typeof maxDiscountPercent === 'number' && maxDiscountPercent > 0 && maxDiscountPercent <= 100 &&
      Math.abs(Math.round(maxDiscountPercent * 100) - maxDiscountPercent * 100) < 1e-7, 'Trần ưu đãi phải lớn hơn 0% và không vượt 100%, tối đa hai chữ số thập phân.');
    normalized.maxDiscountPercent = maxDiscountPercent;
  }
  return normalized;
}

async function validateComboProducts(db, organizationId, conditions) {
  if (!conditions.combo?.length) return;
  const count = await db.product.count({
    where: { id: { in: conditions.combo.map(item => item.productId) }, organizationId, isActive: true,
      category: { organizationId, isActive: true } }
  });
  requireRule(count === conditions.combo.length, 'Combo chỉ được dùng món đang bán của quán này.');
}

function validateCouponValue(type, value, conditions) {
  const amount = Number(value);
  requireRule(Number.isFinite(amount) && amount > 0, 'Mức giảm cần lớn hơn 0.');
  if (type === 'PERCENTAGE') {
    requireRule(amount <= (conditions.maxDiscountPercent ?? 100) &&
      Math.abs(Math.round(amount * 100) - amount * 100) < 1e-7,
    'Mức giảm phần trăm vượt trần ưu đãi hoặc có quá hai chữ số thập phân.');
  } else {
    requireRule(type === 'FIXED' && isVND(amount) && amount < 1e11, 'Mức giảm cố định phải là số nguyên đồng hợp lệ.');
  }
  return amount;
}

function inWindow(now, startTime, endTime) {
  const local = new Date(now.getTime() + 7 * 3600000).toISOString().slice(11, 16);
  return startTime < endTime
    ? local >= startTime && local < endTime
    : local >= startTime || local < endTime;
}

async function calculateDiscount({ db, coupon, lines = [], subtotal, promoDiscount,
  organizationId, orderId, customerIds = [], studentVerified, now = new Date() }) {
  const conditions = coupon?.conditions || {};
  if (conditions.studentOnly) requireRule(studentVerified === true, 'Mã này cần thu ngân xác minh thẻ sinh viên.');
  if (conditions.startTime) requireRule(inWindow(now, conditions.startTime, conditions.endTime), 'Mã giảm giá nằm ngoài khung giờ áp dụng.');
  if (conditions.minQuantity) requireRule(lines.reduce((sum, line) => sum + line.quantity, 0) >= conditions.minQuantity, 'Giỏ chưa đủ số món tối thiểu.');
  if (conditions.minSubtotal) requireRule(subtotal >= conditions.minSubtotal, 'Giỏ chưa đạt tạm tính tối thiểu.');
  if (conditions.combo?.length) {
    requireRule(conditions.combo.every(item => lines.some(line => line.productId === item.productId && line.quantity >= item.quantity)),
      'Giỏ chưa đủ các món và số lượng của combo.');
  }
  if (conditions.firstOrderOnly) {
    requireRule(customerIds.length > 0, 'Hãy chọn hồ sơ khách hàng để xác minh đơn đầu tiên.');
    const previous = await db.order.findFirst({
      where: { organizationId, status: 'PAID', ...(orderId ? { id: { not: orderId } } : {}),
        customers: { some: { id: { in: customerIds } } } },
      select: { id: true },
    });
    requireRule(!previous, 'Mã giảm giá chỉ áp dụng cho đơn đầu tiên của khách.');
  }
  const offer = !coupon ? 0 : coupon.discountType === 'PERCENTAGE'
    ? Math.round(subtotal * Number(coupon.discountValue) / 100)
    : Number(coupon.discountValue);
  const currentPromo = Math.min(subtotal, promoDiscount);
  const cap = conditions.maxDiscountPercent
    ? Math.floor(subtotal * Math.round(conditions.maxDiscountPercent * 100) / 10000) : subtotal;
  if (conditions.maxDiscountPercent) requireRule(currentPromo < cap, 'Ưu đãi đã áp dụng chạm hoặc vượt trần giảm giá của mã.');
  const couponDiscount = Math.min(offer, cap - currentPromo);
  return { couponDiscount, discountAmount: currentPromo + couponDiscount };
}

module.exports = { normalizeConditions, validateComboProducts, validateCouponValue, calculateDiscount, requireRule };
