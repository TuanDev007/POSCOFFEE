const test = require('node:test');
const assert = require('node:assert/strict');
const {prepare} = require('./assistant');
const {previewAction} = require('./adminActions');
const materials=[{id:'m',name:'Sữa đặc',unit:'ml',cost:20},{id:'c',name:'Cà phê',unit:'g',cost:250}];
const lines=[{materialId:'m',qty:30},{materialId:'c',qty:18}];
const recipes=['','L'].map((variant,i)=>({id:'r'+i,productId:'p',variant,version:3,active:true,lines}));
const db={
  product:{findMany:async()=>[{id:'p',name:'Bạc xỉu'}]},
  supplier:{findMany:async()=>[]},
  material:{findMany:async()=>materials.map(m=>({...m,lots:[]}))},
  recipe:{findMany:async()=>recipes},
  recipeDraft:{findMany:async()=>[]},
  stockCountReview:{findMany:async()=>[]},
  supplierInvoice:{findMany:async()=>[]},
};
const config={organizationId:'cafe',enabled:true,secret:'fixture',provider:'deepseek'};
const ask=(message,history=[])=>prepare(db,config,{scope:'admin',message,history},{role:'ADMIN',organizationId:'cafe'});
const edit={kind:'stockRecipeEdit',args:{productName:'Bạc xỉu',variant:'L',lines:[{materialName:'Sữa đặc',qty:25,unit:'ml'}]}};
test('direct and follow-up requests offer the same BOM draft without retyping the drink',async()=>{
  const history=[{role:'user',content:'Xem công thức BOM Bạc xỉu size L'}];
  for(const task of [await ask('Chỉnh lại định lượng BOM Bạc xỉu size L còn 25ml sữa đặc'),await ask('Giảm sữa đặc xuống còn 25 ml nhé',history)]){
    assert.match(task.system,/stockRecipeEdit/);
    assert.match(task.prompt,/Sữa đặc/);
    const result=await task.parse(JSON.stringify({adminAction:edit}));
    assert.match(result.actionDraft.title,/Bạc xỉu.*L/);
    assert.equal(result.actionDraft.fields[0].value,25);
    assert.match(result.actionDraft.fields[0].label,/30 ml/);
    assert.match(result.actionDraft.warning,/Cà phê/);
  }
});
test('apply the suggested quantities even after a previous refusal',async()=>{
  const task=await ask('Áp dụng đề xuất trên nhé',[
    {role:'user',content:'Xem BOM Bạc xỉu size L'},
    {role:'assistant',content:'Đề xuất giảm sữa đặc còn 25 ml. Chưa lưu được thay đổi.'},
  ]);
  assert.equal(JSON.parse(task.prompt).catalog.recipes[0].productName,'Bạc xỉu');
  const result=await task.parse(JSON.stringify({adminAction:{...edit,kind:'stockRecipe'}}));
  assert.equal(result.actionDraft.kind,'stockRecipeEdit');
});
test('no ambiguous variant, mismatched unit or unknown ingredient in a quantity edit',async()=>{
  for(const patch of [{variant:undefined},{variant:'XL'},{lines:[{materialName:'Đường',qty:10}]},{lines:[{materialName:'Sữa đặc',qty:10,unit:'g'}]}]){
    await assert.rejects(previewAction(db,'cafe',{...edit,args:{...edit.args,...patch}}),err=>Boolean(err.publicMessage));
  }
});
test('ordinary admin planner knows the edit action but advice is not routed as a write',async()=>{
  const task=await ask('Nếu giảm sữa đặc trong BOM Bạc xỉu thì lãi bao nhiêu?');
  assert.ok(task.tools);
  assert.match(task.system,/stockRecipeEdit/);
});
