const test=require('node:test');
const assert=require('node:assert/strict');
const {previewPlan,bindPlan,planIntent}=require('./stockPlan');
const {prepare}=require('./assistant');
const {confirmations}=require('./adminActions');
const book={
  products:[{id:'p',name:'Latte',price:35000}],
  recipes:[{id:'r',version:1,productId:'p',variant:'',active:true,lines:[{materialId:'a',qty:15},{materialId:'b',qty:120}]}],
  materials:['Hạt','Sữa','Kem','Đường'].map((name,i)=>({id:'abcd'[i],name,cost:10,min:0,unit:i===1?'ml':'g',buyUnit:i===1?'lít':'kg',factor:1000})),
  suppliers:[{id:'s',name:'Nông trại'}]
};
const recipe=lines=>({type:'recipe',productName:'Latte',lines});
const material={type:'material',materialName:'Hạt',unit:'kg',cost:200000,min:2,supplierName:'Nông trại'};
const add={op:'add',materialName:'Kem',unit:'g',qty:25};
const replace={op:'replace',materialName:'Sữa',newMaterialName:'Đường',qty:10,unit:'g'};
const remove={op:'remove',materialName:'Hạt'};
const items=[recipe([add,replace]),material];
test('multiple edits resolve the current catalog, pin private targets and convert units',async()=>{
  const db={
    product:{findMany:async()=>book.products},
    supplier:{findMany:async()=>book.suppliers},
    material:{findMany:async()=>book.materials.map(m=>({...m,lots:[]}))},
    recipe:{findMany:async()=>book.recipes},
    recipeDraft:{findMany:async()=>[]},
    stockCountReview:{findMany:async()=>[]},
    supplierInvoice:{findMany:async()=>[]},
  };
  const user={id:'u',organizationId:'o',role:'ADMIN'};
  const task=await prepare(db,{organizationId:'o',enabled:true,secret:'fixture',provider:'deepseek'},
    {scope:'admin',message:'Áp dụng các đề xuất trên cho tôi',history:[{role:'user',content:'BOM Latte và giá nhập Hạt'}]},user);
  assert.match(task.system,/stockPlan/);
  const result=await task.parse(JSON.stringify({adminAction:{kind:'stockPlan',args:{items}}}));
  assert.match(result.text,/Latte/);
  const draft=result.actionDraft;
  assert.equal(draft.groups[1].price,35000);
  assert.equal(draft.groups[1].lines[0].costAfter,200);
  assert.equal(draft.groups[1].lines[1].qtyAfter,0);
  assert.equal(draft.groups[1].lines[2].qtyBefore,0);
  const values=Object.fromEntries(draft.fields.map(f=>[f.name,f.value]));
  const [m,r]=bindPlan(draft.snapshot,{...values,materialId:'other',supplierId:'other'});
  assert.deepEqual(m.patch,{cost:200,min:2000,supplierId:'s'});
  assert.deepEqual(r.lines,[{materialId:'a',qty:15},{materialId:'c',qty:25},{materialId:'d',qty:10}]);
  assert.throws(()=>bindPlan(draft.snapshot,{}));
  const issued=confirmations(db).issue(user,result);
  assert.equal(issued.actionDraft.snapshot,undefined);
});
test('removal alone can be reviewed; cost-only changes simulate affected products',()=>{
  const d=previewPlan(book,{items:[recipe([remove])]});
  assert.deepEqual(bindPlan(d.snapshot,{})[0].lines,[{materialId:'b',qty:120}]);
  assert.equal(previewPlan(book,{items:[material]}).groups[1].lines[0].costAfter,200);
});
test('rejects partial or ambiguous changes to the whole plan',()=>{
  for(const item of [recipe([add,add]),recipe([remove,{op:'remove',materialName:'Sữa'}]),
    recipe([{...replace,newMaterialName:'Hạt'}]),{...material,unit:'chai'},{...material,cost:null},
    {...material,supplierName:'không có'}, {...material,ignored:1}, {type:'unknown'}]) {
    assert.throws(()=>previewPlan(book,{items:[item]}),{status:400});
  }
});
test('advice, hypothetical and unrelated requests are not new BOM edits',()=>{
  const history=[{role:'user',content:'Tư vấn BOM Latte'}];
  for(const q of ['Nếu thay sữa thì sao?','Chỉ xem giá vốn','Tạo mã giảm giá 15%','Đổi giá bán Latte','Thêm bàn 8','Thêm món mới giá 35k','Tạo công thức Latte']) {
    assert.equal(planIntent(q,history),false,q);
  }
  assert.equal(planIntent('Áp dụng đề xuất trên',[...history,{role:'user',content:'Tạo mã giảm giá cho khách'}]),false);
  for(const q of ['Thay sữa bằng kem','Xóa đường khỏi công thức','Đổi nhà cung cấp Hạt','Đặt tồn tối thiểu 2 kg','Áp dụng đề xuất trên']) assert.ok(planIntent(q,history),q);
});
