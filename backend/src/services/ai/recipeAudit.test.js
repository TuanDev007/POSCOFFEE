const assert = require('node:assert/strict');
const test = require('node:test');
const { inventoryLookup } = require('./inventoryAssistant');
const { adminPlan, runPlan } = require('./adminPlan');

function inventory(count) {
  const products = Array.from({length:count}, (_, i) => ({
    id:String(i), name:'Món '+i, price:10000, isActive:i !== 1,
  }));
  const materials = [
    {id:'milk', name:'Sữa', unit:'ml', cost:100, dailyUse:2500},
    {id:'unknown', name:'Kem', unit:'g', cost:0},
  ];
  const recipes = products.map(({id}, i) => ({
    productId:id, active:true, variant:i % 2 ? 'L' : '',
    cost:i === 2 ? 3500 : 4000,
    lines:[{materialId:i === 3 ? 'unknown' : 'milk', qty:i === 2 ? 35 : 40}],
  }));
  return {products,materials,recipes,sales:[]};
}

test('whole-menu BOM audit applies a strict cutoff before paging and identifies missing prices', async () => {
  const report = inventory(55);
  const lookup = extra => inventoryLookup({},'cafe',{topics:['recipeAudit'],aboveCostPercent:35,...extra},
    {loadReport:async () => report});
  const {recipeAudit:first} = await lookup({});
  assert.equal(first.scanned,54);
  assert.equal(first.evaluable,53);
  assert.equal(first.matched,52);
  assert.equal(first.rows.length,40);
  assert.equal(first.missingCount,1);
  assert.deepEqual(first.missing[0].missingCosts,['Kem']);
  assert.equal(first.rows[0].grossProfit,6000);
  assert.equal(first.rows[0].grossMarginPercent,60);
  assert.deepEqual(first.rows[0].lines,[{name:'Sữa',qty:40,unit:'ml',unitCost:100,usagePerDay:2500,lineCost:4000}]);
  assert.ok(!first.rows.some(row => ['Món 1','Món 2','Món 3'].includes(row.name)));
  const {recipeAudit:next} = await lookup({recipeOffset:first.nextOffset});
  assert.equal(next.rows.length,12);
  assert.equal(next.nextOffset,null);
});

test('native planner denies stock draft JSON when reports are disabled before database access', async () => {
  const task = adminPlan('Sửa giúp công thức BOM',[],{reports:false});
  await assert.rejects(runPlan({
    task, db:{}, user:{organizationId:'cafe'}, deadline:Date.now()+10000, remaining:5000,
    charge:()=>{}, invoke:async()=>({
      text:JSON.stringify({adminAction:{kind:'stockPlan',args:{}}}), inputTokens:30, outputTokens:15,
    }),
  }), {status:403});
});

test('native planner keeps a safe prior proposal but drops history containing API credentials', () => {
  const task = adminPlan('Áp dụng phương án 2',[
    {role:'assistant',content:'Phương án 2 giảm sữa trong Latte L từ 150 ml còn 140 ml.'},
    {role:'user',content:'sk-fixturekey123456'},
  ],{reports:true},'sk-oldfixture123456');
  const prompt = JSON.parse(task.prompt);
  assert.equal(prompt.summary,undefined);
  assert.equal(prompt.context.length,1);
  assert.match(prompt.context[0].content,/Latte L/);
  assert.match(task.system,/recipeAudit/);
});

test('native mixed request reads evidence then returns an unapplied draft with its analysis', async () => {
  const report = inventory(4);
  report.materials.forEach(material => { material.lots=[]; material.min=0; });
  report.recipes.forEach((recipe,i) => { recipe.id='r'+i; recipe.version=1; });
  const db = {
    product:{findMany:async ({where})=>{
      assert.equal(where.organizationId,'cafe');
      return report.products;
    }},
    posSession:{findMany:async()=>[]},
    supplier:{findMany:async()=>[]},
    material:{findMany:async()=>report.materials},
    recipe:{findMany:async()=>report.recipes},
    recipeDraft:{findMany:async()=>[]},
    stockCountReview:{findMany:async()=>[]},
    supplierInvoice:{findMany:async()=>[]},
    stockMovement:{findMany:async()=>[]},
    stockOrder:{findMany:async()=>[]},
  };
  const message = 'Kiểm tra giá vốn BOM vượt 35%, nêu nguyên nhân và lập bản nháp các thay đổi để tôi duyệt.';
  const task = adminPlan(message,[],{reports:true});
  const request = {
    analysis:'Món 0 đang có tỷ lệ giá vốn 40%. Thử vị với ít sữa hơn trước khi áp dụng.',
    adminAction:{kind:'stockPlan',args:{items:[
      {type:'recipe',productName:'Món 0',variant:'',lines:[{op:'set',materialName:'Sữa',qty:35,unit:'ml'}]},
    ]}},
  };
  const opts = {db,user:{organizationId:'cafe'},deadline:Date.now()+10000,remaining:5000,charge:()=>{}};
  const output = await runPlan({...opts,task,invoke:async ({conversation})=>{
    const usage = {inputTokens:30,outputTokens:15};
    if (conversation.length===2) return {...usage,turn:{role:'assistant',tool_calls:[{
      id:'1',function:{name:'lookup_inventory',arguments:JSON.stringify({topics:['recipeAudit'],aboveCostPercent:35})},
    }]}};
    const {recipeAudit} = JSON.parse(conversation.at(-1).content);
    assert.equal(recipeAudit.matched,1);
    assert.equal(recipeAudit.rows[0].costPercent,40);
    return {...usage,text:JSON.stringify(request)};
  }});
  assert.equal(output.actionDraft?.kind,'stockPlan',output.text);
  assert.match(output.text,/chưa lưu/i);
  assert.match(output.text,/tỷ lệ giá vốn 40%/);
  assert.equal(output.actionDraft.fields[0].value,35);
  const advice = await runPlan({...opts,task:adminPlan('Phân tích các món có tỷ lệ giá vốn BOM cao',[],{reports:true}),
    invoke:async()=>({text:JSON.stringify(request),inputTokens:30,outputTokens:15})});
  assert.equal(advice.actionDraft,undefined);
});
