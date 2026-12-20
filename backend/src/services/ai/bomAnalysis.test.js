const assert = require('node:assert/strict');
const test = require('node:test');
const { inventoryLookup, materialAction } = require('./inventoryAssistant');
const { adminPlan } = require('./adminPlan');

const report = {
  materials:[{id:'milk',name:'Sữa tươi'}],
  suppliers:[{id:'s',name:'Nhà cung cấp A'}],
  recipes:[], products:[],sales:[],movements:[],
  costing:{
    priceHistory:[{name:'Sữa tươi',unit:'ml',points:[{date:new Date(Date.now()-86400000).toISOString(),cost:32,supplierId:'s'},
      {date:new Date().toISOString(),cost:38,supplierId:'s'}],suppliers:[]}],
    dishes:[{name:'Latte',price:35000,currentCost:14000,targetPercent:30,costPercent:40,overTarget:true}],
  },
  invoicing:{invoices:[{id:'i',number:'A-001',supplierId:'s',total:76000, balance:38000,
    lines:[{materialId:'milk',qty:2000,unitCost:38,receivedQty:2000,receivedUnitCost:32}],
    payments:[{amount:38000,by:'private'}],extractedText:'Sữa tươi 2000 ml'}]},
  outlook:[{name:'Sữa tươi',unit:'ml',available:1000,suggested:2000,supplier:'Nhà cung cấp A',unitCost:38}],
  audit:{rows:[{name:'Sữa tươi',unit:'ml',delta:-500,lossValue:16000}]},
};
const lookup = (input, allowDocuments=false) => inventoryLookup({},'test-org',input,{loadReport:()=>report,allowDocuments});

test('BOM agent reads several evidence sources with exact quantities and bounded order advice', async()=>{
  const result = await lookup({topics:['priceDrift','margin','audit','reorderDraft','outlook'],budget:57000});
  assert.equal(result.priceHistory.rows[0].changePercent,18.75);
  assert.equal(result.dishes.rows[0].grossMargin,21000);
  assert.equal(result.audit.inventory.rows[0].lossValue,16000);
  assert.equal(result.outlook.rows[0].available,1000);
  assert.equal(result.reorderDraft.items[0].quantity,1500);
  assert.equal(result.reorderDraft.estimatedTotal,57000);
});

test('stored invoice text requires feature permission plus a single filtered invoice',async()=>{
  const request = {topics:['invoice'],search:'A-001',includeInvoiceText:true};
  const summary = (await lookup(request)).invoice.rows[0];
  assert.equal(summary.paid,38000);
  assert.equal(summary.lines[0].receivedUnitCost,32);
  assert.equal(summary.extractedText,undefined);
  assert.equal(summary.payments,undefined);
  assert.equal((await lookup(request,true)).invoice.rows[0].extractedText,'Sữa tươi 2000 ml');
  assert.equal((await lookup({...request,search:''},true)).invoice.rows[0].extractedText,undefined);
});

test('BOM reporting cannot run when admin reports are disabled or filters are invalid',async()=>{
  const hasInventory = plan => plan.tools.some(item=>item.function.name==='lookup_inventory');
  assert.ok(hasInventory(adminPlan('Phân tích giá vốn Latte',[],{reports:true})));
  assert.equal(hasInventory(adminPlan('Phân tích giá vốn Latte',[],{reports:false})),false);
  assert.match((await lookup({topics:['invoice'],budget:-4})).text,/không hợp lệ/);
  assert.match((await lookup({topics:['writeInvoice']})).text,/chọn nhóm/);
});

test('planning reorder lists preserves read-only behavior while explicit stock entry can preview',()=>{
  assert.equal(materialAction('So sánh công nợ và lập danh sách nguyên liệu cần nhập tuần tới'),false);
  assert.equal(materialAction('Lập phiếu nhập sữa tươi'),true);
  assert.equal(materialAction('Ghi hao hụt 10 ml nguyên liệu Espresso'),true);
  assert.equal(materialAction('Tạo bản nháp công thức Latte'),true);
  assert.equal(materialAction('Không tạo phiếu nhập, chỉ phân tích kho'),false);
});
