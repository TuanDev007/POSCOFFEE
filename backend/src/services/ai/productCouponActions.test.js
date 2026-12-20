const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, preview, execute } = require('./productCouponActions');
const { previewAction } = require('./adminActions');

test('AI confirmation displays restrictions and saves the server-approved rules only', async () => {
  const conditions = { studentOnly:true, startTime:'14:00', endTime:'16:00', maxDiscountPercent:15 };
  const values = { code:'SV15', discountType:'PERCENTAGE', discountValue:15 };
  let saved;
  const db = { coupon:{create:async ({data})=>{ saved = data; }} };
  const { actionDraft } = await previewAction(db,'cafe-a',{ kind:'couponCreate', args:{...values, conditions} });
  assert.match(actionDraft.warning,/sinh viên.*14:00.*16:00/s);
  await execute(db,'cafe-a','couponCreate',{...values,conditions:{}},actionDraft);
  assert.deepEqual(saved.conditions,conditions);
  await assert.rejects(execute(db,'cafe-a','couponCreate',{...values,discountValue:20},actionDraft),{status:400});
  await assert.rejects(previewAction(db,'cafe-a',{kind:'couponCreate',args:{...values,conditions:{membersOnly:true}}}),{status:400});
  await assert.rejects(previewAction(db,'cafe-a',{kind:'couponCreate',args:values},false,
    'Tạo mã SV15 chỉ cho sinh viên, tối đa 15%'),{status:400});
  await assert.rejects(previewAction(db,'cafe-a',{kind:'couponCreate',args:{...values,conditions:{...conditions,maxDiscountPercent:20}}},
    false,'Tạo mã SV15 chỉ cho sinh viên, tối đa 15%'),{status:400});
  await assert.rejects(previewAction(db,'cafe-a',{kind:'couponCreate',args:{...values,conditions}},
    false,'Tạo mã SV15 cho sinh viên từ 14h đến 15h'),{status:400});
});

test('coupon combo by name resolves current cafe products and rejects an item that stops selling before confirmation', async () => {
  const item = {id:'today-latte',name:'Latte'};
  let active = true;
  const db = { product:{
    findMany:async ({where})=>{ assert.equal(where.organizationId,'cafe-a'); return [item]; },
    count:async ({where})=>{
      assert.deepEqual(where.id.in,[item.id]);
      assert.equal(where.organizationId,'cafe-a');
      assert.equal(where.isActive,true);
      return active ? 1 : 0;
    },
  }};
  const values = {code:'LATTE10',discountType:'PERCENTAGE',discountValue:10};
  const {actionDraft} = await previewAction(db,'cafe-a',{kind:'couponCreate',args:{
    ...values,conditions:{combo:[{name:'Latte',quantity:2}]}
  }},false,'Tạo mã LATTE10 cho combo hai Latte');
  assert.match(actionDraft.warning,/2 × Latte/);
  active = false;
  await assert.rejects(execute(db,'cafe-a','couponCreate',values,actionDraft),{status:400});
});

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
