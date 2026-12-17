import assert from 'node:assert/strict';
import test from 'node:test';
import { describeCoupon, serializeConditions } from './couponConditions.js';

test('serializes numeric and combo form inputs and omits absent checkboxes', () => {
  assert.deepEqual(serializeConditions({
    studentOnly: true, firstOrderOnly: false, minQuantity: '', minSubtotal: '0',
    maxDiscountPercent: '15', startTime: '22:00', endTime: '01:00',
    combo: [{ productId: 'coffee', quantity: '2' }],
  }), {
    studentOnly: true, minSubtotal: 0, maxDiscountPercent: 15, startTime: '22:00',
    endTime: '01:00', combo: [{ productId: 'coffee', quantity: 2 }],
  });
  assert.deepEqual(serializeConditions({}), {});
});

test('shows short Vietnamese labels for the existing rules', () => {
  const labels = describeCoupon({ studentOnly: true, minQuantity: 2, maxDiscountPercent: 15,
    combo: [{ productId: 'coffee', quantity: 1 }] }, [{ id: 'coffee', name: 'Cà phê' }]);
  assert.deepEqual(labels, ['Sinh viên có thẻ', 'Từ 2 món', 'Tổng giảm tối đa 15%', '1 × Cà phê']);
});
