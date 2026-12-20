const {test}=require('node:test');
const assert=require('node:assert/strict');
const {report}=require('./bom4');
const {inventoryLookup}=require('./ai/inventoryAssistant');

function book() {
  return {
    materials:[{id:'a',name:'Cà phê hạt',unit:'g',cost:320},{id:'b',name:'Sữa đặc',unit:'ml',cost:55}],
    recipes:[{id:'r',active:true,productId:'p',variant:'',lines:[{materialId:'a',qty:18}]}],
    products:[{id:'p',name:'Espresso',price:24000,isActive:true}],
  };
}
test('BOM 4 keeps 53 ingredient references and excludes unconvertible, unavailable and anomalous prices',()=>{
  const catalog=[...require('./bomSupplyA.json'),...require('./bomSupplyB.json')];
  assert.equal(new Set(catalog.map(q=>q.name)).size,53);
  const b=book();
  b.materials.push({id:'c',name:'Mì spaghetti khô',unit:'g',cost:78});
  const before=structuredClone(b);
  const [coffee,milk,pasta]=report(b).materials;
  assert.equal(coffee.newCost,345);
  assert.equal(milk.newCost,55);
  assert.equal(pasta.newCost,78);
  assert.deepEqual(b,before);
  b.materials[0].cost=10;
  assert.equal(report(b).materials[0].reference,null);
});
test('BOM 4 simulates loss, packaging, fees and overhead without changing a custom portion',()=>{
  const b=book();
  const {dishes:[d],overhead}=report(b);
  assert.equal(d.cost,5760);
  assert.equal(d.newCost,6210);
  const full=6210/0.97+2200+overhead;
  assert.equal(d.breakEven,Math.ceil(full/(.95*.92)));
  assert.equal(d.floor,Math.ceil(full/(.95*.77)/1000)*1000);
  assert(d.margin>=15);
  b.products[0].name='Americano đá';
  b.materials[0].cost=400;
  const trial=report(b).dishes[0];
  assert.equal(trial.lines[0].newQty,20);
  assert.equal(trial.newCost,8000);
  b.recipes[0].variant='XL';
  assert.equal(report(b).dishes[0].newCost,7200);
  b.recipes[0].variant='';
  b.recipes[0].lines[0].qty=28;
  assert.equal(report(b).dishes[0].lines[0].newQty,28);
  b.recipes[0].active=false;
  assert.equal(report(b).dishes.length,0);
});
test('AI inventory lookup separates scenario and actual costs, filters by vendor, and paginates',async()=>{
  const b=book();
  b.products=Array.from({length:12},(_,id)=>({...b.products[0],id}));
  b.recipes=b.products.map(p=>({...b.recipes[0],productId:p.id}));
  const loadReport=async()=>({...b,bom4:report(b)});
  const ask=async filter=>(await inventoryLookup(null,'org',{topics:['bomMarket'],...filter},{loadReport})).bomMarket;
  assert.equal((await ask({})).nextOffset,10);
  assert.equal((await ask({recipeOffset:10})).rows.length,4);
  const result=await ask({search:'Siori'});
  assert.equal(result.simulation,true);
  assert.equal(result.rows[0].cost,320);
  assert.equal(result.rows[0].newCost,345);
});
