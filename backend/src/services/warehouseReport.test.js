const test=require('node:test');
const assert=require('node:assert/strict');
const {range,summarize}=require('./warehouseReport');
const now=Date.parse('2026-12-01T17:01Z');
const data={products:[{id:'p',name:'Latte'}],materials:[],bom4:{overhead:100,dishes:[
  {productId:'p',cost:200,packaging:30,lossPercent:0,lines:[{materialId:'m',qty:12}]}
]}};
const order={id:'a',orderNumber:'X',total:950,taxAmount:50,updatedAt:new Date(now),payments:[],
  lines:[{productId:'p',quantity:2,lineTotal:1000}]};
const {start,end}=range({preset:'today'},now);
test('VN period boundaries, leap day and invalid ranges',()=>{
  assert.equal(new Date(start).toISOString(),'2026-12-01T17:00:00.000Z');
  assert.equal(end-start,86400000);
  const feb=range({preset:'lastMonth'},Date.parse('2024-03-12'));
  assert.equal(feb.end-feb.start,29*86400000);
  for(const from of ['2025-02-29','2026-01-01','2020-01-01'])assert.throws(()=>range({preset:'custom',from,to:'2025-12-31'}));
});
test('pre-BOM paid order estimates use historical net revenue and current recipe, never movement',()=>{
  const copy=structuredClone(order);
  const r=summarize(data,[order],new Map(),[],start,end);
  assert.deepEqual(order,copy);
  assert.equal(r.summary.estimatedOrders,1);
  assert.equal(r.summary.issued,0);
  assert.equal(r.summary.revenue,900);
  assert.equal(r.products[0].profit,240);
  assert.equal(r.estimates[0].qty,24);
});
test('pinned actual cost wins over estimates, split payments count once',()=>{
  const r=summarize(data,[{...order,payments:[{createdAt:new Date(now)},{createdAt:new Date(now-1000)}]}],
    new Map([['a',[{productId:'p',qty:2,cost:370}]]]),[],start,end);
  assert.equal(r.summary.paidOrders,1);
  assert.equal(r.summary.actualCost,370);
  assert.equal(r.estimates.length,0);
});
test('missing variant is not assumed to cost zero, total allocated discount is exact',()=>{
  const r=summarize(data,[{...order,lines:[...order.lines,{...order.lines[0],note:'[BOM:XL]',lineTotal:333}]}],new Map(),[],start,end);
  assert.equal(r.orders[0].cost,null);
  assert.equal(r.products.find(p=>p.mode==='missing').profit,null);
  assert.equal(r.products.reduce((sum,x)=>sum+x.revenue,0),900);
});
