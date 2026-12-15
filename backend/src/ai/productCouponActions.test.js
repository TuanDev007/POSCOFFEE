const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, preview, execute } = require('./productCouponActions');

test('Vietnamese commands preserve product names and parse prices, coupon amounts and a percentage threshold', () => {
  assert.deepEqual(parse('Đổi giá cà phê sữa đá thành 35.000 ₫'), {kind:'productPrice',args:{name:'cà phê sữa đá',price:35000}});
  assert.deepEqual(parse('tao ma giam gia TET30 giam 30%'), {kind:'couponCreate',args:{code:'TET30',discountType:'PERCENTAGE',discountValue:30}});
  assert.deepEqual(parse('Tắt hết những mã giảm giá trên 50% cho tôi'), {kind:'couponToggle',args:{enabled:false,above:50}});
  assert.equal(parse('Tắt mã WELCOME20 có ảnh hưởng gì không?'), null);
});

test('a changed price makes the preview stale and prevents updating across tenants', async () => {
  const item = {id:'p1',name:'Latte',price:25000,isActive:true};
  const db = {product:{
    findMany:async ({where}) => {
      assert.equal(where.organizationId,'cafe-a');
      return [item];
    },
    updateMany:async ({where}) => {
      assert.equal(where.organizationId,'cafe-a');
      return {count:item.price === where.price ? 1 : 0};
    },
  }};
  const draft = await preview(db,'cafe-a','productPrice',{name:'Latte',price:32000});
  assert.equal(draft.fields[0].value,'p1');
  item.price = 30000;
  await assert.rejects(execute(db,'cafe-a','productPrice',{productId:'p1',price:32000},draft),{status:409});
  await assert.rejects(execute(db,'cafe-a','productPrice',{productId:'foreign',price:32000},draft),{status:400});
});
