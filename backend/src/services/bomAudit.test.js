const test = require('node:test');
const assert = require('node:assert/strict');
const {audit,forecast,propose,review}=require('./bomAudit');

const m={id:'A',name:'Sữa',unit:'ml',stock:72,available:60,min:62,cost:30,lots:[{id:'L',qty:72,reserved:12}]};
const helpers={num:Number,str:s=>s??'',find:(rows,id)=>rows.find(x=>x.id===id),
  requireValue:(ok,msg)=>{if(!ok)throw Error(msg);},move:()=>assert.fail('unexpected adjustment')};

test('physical ledger excludes reservations and post-preparation cancellations',()=>{
  const log=[['IN',20],['RESERVE',-30],['RELEASE',5],['SALE',-25],['CANCEL',-25],['WASTE',-3],['COUNT',-20]]
    .map(([kind,qty])=>({materialId:m.id,kind,qty,cost:m.cost}));
  const [row]=audit([m],log,[],[]).rows;
  assert.equal(row.opening,100);
  assert.equal(row.expected,92);
  assert.equal(row.lossValue,600);
  assert.equal(row.actualUsage,45);
  assert.equal(audit([m],[],[],[]).rows[0].actualUsage,null);
});
test('stale count cannot overwrite new stock, rejection retains explanation',()=>{
  const book={materials:[structuredClone(m)],reviews:[],actor:'An'};
  const actor={id:'1'};
  const req={materialId:m.id,qty:55};
  propose(book,req,actor,helpers);
  assert.throws(()=>propose(book,req,actor,helpers),/chờ duyệt/);
  book.materials[0].lots[0].qty=73;
  const record={id:book.reviews[0].id,decision:'approve',note:'Đếm lại'};
  assert.throws(()=>review(book,record,actor,helpers),/đã thay đổi/);
  review(book,{...record,decision:'reject'},actor,helpers);
  assert.equal(book.reviews[0].note,record.note);
  assert.throws(()=>review(book,record,actor,helpers),/đã được xử lý/);
});
test('Vietnam weekday forecast excludes current partial day and compares latest supplier quotes',()=>{
  const now=Date.parse('2026-12-18T18:00:00Z');
  const moves=[7,14,21,28,0].map(offset=>({materialId:m.id,date:new Date(now-offset*86400000).toISOString(),kind:'SALE',qty:-10}));
  const receipts=[['s1',3,10],['s1',1,22],['s2',2,18]].map(([supplierId,offset,cost])=>({supplierId,cost,kind:'IN',materialId:m.id,date:new Date(now-offset*86400000).toISOString()}));
  const [result]=forecast([m],[...moves,...receipts],[{id:'s1'},{id:'s2'}],now);
  assert.equal(result.week[0].date,'2026-12-19');
  assert.equal(result.week[0].qty,10);
  assert.equal(result.suggested,12);
  assert.equal(result.supplierId,'s2');
});
