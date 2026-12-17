const assert = require('node:assert/strict');
const test = require('node:test');
const { discounts, discountTopics } = require('./discounts');
const { shopQuery } = require('./shopQueries');

test('best coupon asks for a subtotal then compares fixed and percentage amounts locally', async () => {
  const db = { coupon:{findMany:async ({where})=>{
    assert.deepEqual(where,{organizationId:'shop',isActive:true});
    return [{code:'FIX',discountType:'FIXED',discountValue:15000},
      {code:'RATE',discountType:'PERCENTAGE',discountValue:20}];
  }}};
  const question = 'Mã giảm giá nào lợi nhất?';
  assert.deepEqual(discountTopics(question),['bestCoupon']);
  const prompt = await discounts.bestCoupon.run(db,'shop',question);
  assert.match(prompt.text,/bao nhiêu tiền/);
  const history = [{role:'user',content:question},{role:'assistant',content:prompt.text}];
  assert.deepEqual(discountTopics('tầm 50k nha',history),['bestCoupon']);
  assert.deepEqual(discountTopics('100.000 đồng',history),['bestCoupon']);
  assert.match((await shopQuery(db,'shop','100.000 đồng',history)).text,/RATE.*20\.000.*80\.000/);
  assert.match((await discounts.bestCoupon.run(db,'shop','Đơn 100000 đồng thì nên dùng mã giảm giá nào lợi nhất?')).text,/RATE.*20\.000.*80\.000/);
  assert.match((await discounts.bestCoupon.run(db,'shop','tầm 50k nha')).text,/FIX.*15\.000.*35\.000/);
  assert.match((await discounts.bestCoupon.run(db,'shop','đơn 120.000đ')).text,/RATE.*24\.000.*96\.000/);
  assert.match((await discounts.bestCoupon.run(db,'shop','50k hay 120k')).text,/bao nhiêu tiền/);
});

test('coupon lookup describes eligibility without treating conditional codes as generally usable', async () => {
  const row = { code:'SV50', discountType:'PERCENTAGE', discountValue:50, usageCount:0, isActive:true,
    conditions:{studentOnly:true,startTime:'14:00',endTime:'16:00',minSubtotal:80000} };
  const db = { coupon:{findMany:async()=>[row,{code:'REG10',discountType:'PERCENTAGE',discountValue:10}]} };
  const list = await discounts.coupons.run(db,'shop','Các mã đang hoạt động');
  assert.match(list.text,/SV50.*sinh viên.*14:00.*16:00/s);
  const comparison = await discounts.bestCoupon.run(db,'shop','cho đơn 100k');
  assert.match(comparison.text,/REG10.*10\.000/);
  assert.match(comparison.text,/SV50.*điều kiện/);
});

test('the screenshot question lists active coupons with their actual values', async () => {
  const question = 'Cho tôi xem các mã giảm giá đang hoạt động';
  assert.deepEqual(discountTopics(question), ['coupons']);
  const db = { coupon: { findMany: async ({ where, select }) => {
    assert.deepEqual(where, { organizationId: 'shop', isActive: true });
    assert.equal(select.usageCount, true);
    return [{ code: 'CAFE10', discountType: 'PERCENTAGE', discountValue: '10', usageCount: 2, isActive: true }];
  }}};
  const answer = await discounts.coupons.run(db, 'shop', question);
  assert.match(answer.text, /CAFE10.*10%.*2 lượt/);
});

test('discount followups inherit the topic and can change status', async () => {
  const history = [{ role: 'user', content: 'Các mã giảm giá đang bật' }];
  const question = 'Còn các mã đã tắt thì sao?';
  assert.deepEqual(discountTopics(question, history), ['coupons']);
  const db = { coupon: { findMany: async ({ where }) => {
    assert.equal(where.isActive, false);
    return [];
  }}};
  assert.match((await discounts.coupons.run(db, 'shop', question, history)).text, /chưa có.*đã tắt/i);
  assert.deepEqual(discountTopics('Hôm qua doanh thu bao nhiêu?', history), []);
});

test('named coupon uses tenant and case-insensitive exact matching', async () => {
  const db = { coupon: { findMany: async ({ where }) => {
    assert.deepEqual(where, { organizationId: 'shop', code: { equals: 'cafe-10', mode: 'insensitive' } });
    return [{ code: 'CAFE-10', discountValue: '10000', discountType: 'FIXED', isActive: false, usageCount: 8 }];
  }}};
  const question = 'Mã CAFE-10 đã được dùng mấy lần?';
  assert.deepEqual(discountTopics(question), ['coupons']);
  assert.match((await discounts.coupons.run(db, 'shop', question)).text, /CAFE-10.*10\.000.*đã tắt.*8 lượt/);
});

test('a letter-only coupon code is treated as a named lookup', async () => {
  const db = { coupon: { findMany: async ({ where }) => {
    assert.equal(where.code.equals, 'coffee');
    assert.equal(where.isActive, undefined);
    return [];
  }}};
  const question = 'Mã COFFEE giảm bao nhiêu?';
  assert.deepEqual(discountTopics(question), ['coupons']);
  assert.match((await discounts.coupons.run(db, 'shop', question)).text, /COFFEE/);
});

test('explicit promotion lookup reads eligibility of current campaigns', async () => {
  const db = { promotion: { findMany: async ({ where }) => {
    assert.deepEqual(where, { organizationId: 'shop', isActive: true });
    return [{ name:'Combo sáng', applyTo:'ORDER', discountType:'FIXED', discountValue:'15000',
      minOrderAmount:'120000', isActive:true }];
  }}};
  const question = 'Liệt kê các chương trình khuyến mại hiện tại';
  assert.deepEqual(discountTopics(question), ['promotions']);
  assert.match((await discounts.promotions.run(db, 'shop', question)).text, /Combo sáng.*15\.000.*120\.000/);
});

test('discount lookups require a tenant and decline to present historical status as current', async () => {
  await assert.rejects(discounts.coupons.run({}, undefined, 'Mã giảm giá nào đang bật?'));
  assert.match((await discounts.promotions.run({}, 'shop', 'Hôm qua có khuyến mãi nào?')).text, /lịch sử/);
  assert.deepEqual(discountTopics('Mã giảm giá và chương trình khuyến mãi hiện tại'), ['coupons', 'promotions']);
});
