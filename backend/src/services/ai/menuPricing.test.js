const {test}=require('node:test');
const assert=require('node:assert/strict');
const {inventoryLookup}=require('./inventoryAssistant');
const {confirmations,previewAction}=require('./adminActions');

test('BOM pricing merges recorded sales and models extra volume using contribution before fixed costs',async()=>{
  const productId='coffee';
  const assumptions={channels:{takeaway:{discount:0,platform:0,payment:0,tax:0}}};
  const report={materials:[],bom5:{assumptions,dishes:[
    {productId,name:'Cà phê',price:42000,channels:{takeaway:{direct:9000,full:22000}}},
  ]},sales:[
    {productId,qty:24,revenue:1008000,cost:180000},
    {productId,qty:6,revenue:252000,cost:45000},
  ]};
  const ask=trialPrice=>inventoryLookup(null,'cafe',{topics:['bomPricing'],search:'ca phe',trialPrice},{loadReport:()=>report});
  const {bomPricing}=await ask(29000);
  assert.equal(bomPricing.salesHistoryDays,30);
  const [dish]=bomPricing.rows;
  assert.equal(dish.sales30d.qty,30);
  assert.equal(dish.scenario.oldContribution,33000);
  assert.equal(dish.scenario.newContribution,20000);
  assert.equal(dish.scenario.requiredQty,50);
  assert.equal(dish.scenario.extraQty,20);
  assert.equal((await ask(9000)).bomPricing.rows[0].scenario.requiredQty,null);
  assert.match((await ask(-1)).text,/không hợp lệ/);
});

test('menu pricing previews reject changed prices, cross-tenant products, and what-if requests',async()=>{
  const item={productId:'coffee',expectedPrice:42000,price:29000};
  const request={kind:'menuPrices',args:{items:[item]}};
  const message='Lập bản nháp đổi giá bán Americano';
  const db={product:{findMany:async({where})=>where.organizationId === 'cafe'
    ? [{id:'coffee',price:42000,name:'Americano'}] : []}};
  await assert.rejects(previewAction(db,'cafe',request,false,'Giả sử đổi giá bán Americano'),{status:400});
  await assert.rejects(previewAction(db,'cafe2',request,false,message),{status:409});
  await assert.rejects(previewAction(db,'cafe',{...request,args:{items:[{...item,expectedPrice:41000}]}},false,message),{status:409});
  const result=await previewAction(db,'cafe',request,false,message);
  const {actionDraft}=confirmations(db).issue({id:'admin',organizationId:'cafe'},result);
  assert.equal(actionDraft.groups[0].title,'Americano');
  assert.equal(actionDraft.snapshot,undefined);
  assert.equal(typeof actionDraft.token,'string');
});

test('confirming an AI draft uses the reviewed prices and expires the token',async()=>{
  const user={id:'admin',organizationId:'cafe',role:'ADMIN'};
  const edits=[];
  const product={
    findMany:async()=>[{id:'coffee',name:'Americano',price:42000}],
    updateMany:async change=>{ edits.push(change); return {count:1}; },
  };
  const tx={product,$queryRaw:async()=>[],menuPriceChange:{create:async()=>{}},
    aiSettings:{findUniqueOrThrow:async()=>({audit:[]}),update:async()=>{}}};
  const db={product,$transaction:async run=>run(tx)};
  const request={kind:'menuPrices',args:{items:[{productId:'coffee',expectedPrice:42000,price:29000}]}};
  const confirmationsForUser=confirmations(db);
  const {actionDraft:{token}}=confirmationsForUser.issue(user,
    await previewAction(db,user.organizationId,request,false,'Lập bản nháp điều chỉnh giá món Americano'));
  const confirm={kind:request.kind,token,confirmed:true,values:{}};
  await assert.rejects(confirmationsForUser.commit({...user,id:'other'},confirm),{status:403});
  await assert.rejects(confirmationsForUser.commit(user,{...confirm,values:{price:1}}),{status:400});
  assert.equal(edits.length,0);
  await confirmationsForUser.commit(user,confirm);
  assert.deepEqual(edits,[{where:{organizationId:'cafe',id:'coffee',isActive:true,name:'Americano',price:42000},
    data:{price:29000}}]);
  await assert.rejects(confirmationsForUser.commit(user,confirm),{status:409});
});
