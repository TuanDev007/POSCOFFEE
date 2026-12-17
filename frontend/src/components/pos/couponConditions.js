import { formatVND } from '../../utils/currency.js';

export function describeCoupon(conditions, products) {
  if (!conditions) return [];
  const { studentOnly, firstOrderOnly, startTime, endTime, combo, minQuantity, minSubtotal, maxDiscountPercent } = conditions;
  return [
    studentOnly && 'Sinh viên có thẻ',
    firstOrderOnly && 'Đơn đầu tiên',
    startTime && endTime && `${startTime}–${endTime} (giờ Việt Nam)`,
    minQuantity && `Từ ${minQuantity} món`,
    minSubtotal > 0 && `Từ ${formatVND(minSubtotal)} trước giảm giá và thuế`,
    maxDiscountPercent && `Tổng giảm tối đa ${maxDiscountPercent}%`,
    ...((combo || []).map(({ productId, quantity }) =>
      `${quantity} × ${products.find(product => product.id === productId)?.name || 'Món không còn trong danh sách'}`)),
  ].filter(Boolean);
}

export function serializeConditions(values) {
  const conditions = {};
  for (const name of ['studentOnly', 'firstOrderOnly', 'startTime', 'endTime']) {
    if (values[name]) conditions[name] = values[name];
  }
  for (const name of ['minQuantity', 'minSubtotal', 'maxDiscountPercent']) {
    if (values[name] !== undefined && values[name] !== '') conditions[name] = Number(values[name]);
  }
  if (values.combo?.length) {
    conditions.combo = values.combo.map(({ productId, quantity }) => ({ productId, quantity: Number(quantity) }));
  }
  return conditions;
}
