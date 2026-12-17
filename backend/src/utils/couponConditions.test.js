const assert = require('node:assert/strict');
const test = require('node:test');
const { normalizeConditions, validateCouponValue, calculateDiscount } = require('./couponConditions');

test('normalizes a combo and rejects partial time windows and percent values above the cap', () => {
  const conditions = normalizeConditions({
    combo: [{ productId: 'tea', quantity: 1 }, { productId: 'cake', quantity: 2 }],
    startTime: '22:00', endTime: '02:00', maxDiscountPercent: 15,
  });
  assert.equal(conditions.combo.length, 2);
  assert.throws(() => normalizeConditions({ startTime: '14:00' }), { status: 400 });
  assert.throws(() => validateCouponValue('PERCENTAGE', 20, conditions), { status: 400 });
});

test('requires student verification, a new customer, a complete combo and Vietnam time window', async () => {
  const coupon = { discountType: 'PERCENTAGE', discountValue: 15, conditions: normalizeConditions({
    studentOnly: true, firstOrderOnly: true, startTime: '22:00', endTime: '02:00',
    combo: [{ productId: 'tea', quantity: 1 }, { productId: 'cake', quantity: 1 }],
    minQuantity: 2, minSubtotal: 80000, maxDiscountPercent: 15
  }) };
  let paid = null;
  const db = { order: { findFirst: async ({ where }) => {
    assert.equal(where.organizationId, 'shop');
    assert.equal(where.status, 'PAID');
    assert.equal(where.id.not, 'draft');
    return paid;
  } } };
  const input = { db, coupon, organizationId: 'shop', orderId: 'draft', customerIds: ['customer'],
    studentVerified: true, subtotal: 100000, promoDiscount: 5000,
    lines: [{ productId: 'tea', quantity: 1 }, { productId: 'cake', quantity: 1 }],
    now: new Date('2026-12-17T17:30:00Z') };
  assert.deepEqual(await calculateDiscount(input), { couponDiscount: 10000, discountAmount: 15000 });
  await assert.rejects(calculateDiscount({ ...input, studentVerified: false }), /sinh viên/);
  await assert.rejects(calculateDiscount({ ...input, now: new Date('2026-12-17T07:00:00Z') }), /khung giờ/);
  await assert.rejects(calculateDiscount({ ...input, lines: input.lines.slice(0,1) }), /số món/);
  await assert.rejects(calculateDiscount({ ...input, customerIds: [] }), /khách hàng/);
  await assert.rejects(calculateDiscount({ ...input, promoDiscount: 15000 }), /trần/);
  paid = { id: 'paid' };
  await assert.rejects(calculateDiscount(input), /đơn đầu tiên/);
});

test('legacy coupons still stack and clamp at subtotal', async () => {
  const options = { subtotal: 1000, promoDiscount: 900,
    coupon: { discountType: 'FIXED', discountValue: 500, conditions: {} } };
  assert.deepEqual(await calculateDiscount(options), { couponDiscount: 100, discountAmount: 1000 });
});
