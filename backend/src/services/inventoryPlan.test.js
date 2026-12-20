const test=require('node:test');
const assert=require('node:assert/strict');
const {inventoryWrite}=require('./inventory');

const admin={id:'owner',role:'ADMIN',organizationId:'shop'};
const recipe={
  type:'recipe',recipeId:'r1',expectedPrice:40000,expectedCosts:{coffee:100,milk:200,soy:150},
  lines:[{materialId:'coffee',qty:20},{materialId:'soy',qty:120}],
};
const material={
  type:'material',materialId:'soy',before:{cost:150,min:500,supplierId:null},
  patch:{cost:180,min:900,supplierId:'supplier'},
};
function fixture({discardWrite=false}={}) {
  let data={
    materials:[
      {id:'coffee',name:'Cà phê',unit:'g',cost:100,buyUnit:'g',factor:1,min:0,category:'',location:'',allergens:'',image:'',supplierId:null,lots:[]},
      {id:'milk',name:'Sữa tươi',unit:'ml',cost:200,buyUnit:'ml',factor:1,min:0,category:'',location:'',allergens:'',image:'',supplierId:null,lots:[]},
      {id:'soy',name:'Sữa đậu nành',unit:'ml',cost:150,min:500,buyUnit:'ml',factor:1,category:'',location:'',allergens:'',image:'',supplierId:null,lots:[{id:'l1',code:'L1',cost:130,qty:800,reserved:0,expiry:'',supplierId:null}]},
    ],
    suppliers:[{id:'supplier',name:'Nhà cung cấp',phone:'',address:''}],
    recipes:[{id:'r1',productId:'p1',materialId:null,version:1,active:true,variant:'L',batchYield:1,lossPercent:0,actor:'',createdAt:new Date('2026-01-01'),
      lines:[{materialId:'coffee',qty:18},{materialId:'milk',qty:120}]}],
    drafts:[],
    reviews:[],
    invoices:[],
  };
  let writeCount=0;
  function makeTx(state) {
    const mutate = fn => { writeCount++; if(!discardWrite) fn(state); };
    return {
      $queryRaw:async ()=>[],
      $executeRaw:async ([query])=>assert.ok(!query.includes('"StockMovement"'),'Cannot write movements for catalog edits'),
      supplier:{
        findMany:async()=>structuredClone(state.suppliers),
        upsert:async({where,update,create})=>mutate(s=>{
          const i=s.suppliers.findIndex(x=>x.id===where.id);
          if(i>=0) Object.assign(s.suppliers[i],update); else s.suppliers.push(create);
        }),
      },
      material:{
        findMany:async()=>structuredClone(state.materials),
        upsert:async({where,update,create})=>mutate(s=>{
          const i=s.materials.findIndex(x=>x.id===where.id);
          if(i>=0) Object.assign(s.materials[i],update); else s.materials.push({...create,lots:[]});
        }),
      },
      materialLot:{
        upsert:async({where,update,create})=>mutate(s=>{
          const m=s.materials.find(x=>x.id===create.materialId);
          const i=m.lots.findIndex(x=>x.id===where.id);
          if(i>=0) Object.assign(m.lots[i],update); else m.lots.push(create);
        }),
      },
      recipe:{
        findMany:async()=>structuredClone(state.recipes),
        update:async({where,data:patch})=>mutate(s=>{
          const r=s.recipes.find(x=>x.id===where.id);
          if(r) Object.assign(r,patch);
        }),
        create:async({data:rec})=>mutate(s=>{
          s.recipes.unshift({...rec,lines:rec.lines?.create||[]});
        }),
      },
      recipeDraft:{findMany:async()=>[],deleteMany:async()=>{}},
      stockCountReview:{findMany:async()=>[]},
      supplierInvoice:{findMany:async()=>[],deleteMany:async()=>{}},
      stockMovement:{createMany:async()=>{ throw new Error('Cannot write movements for catalog edits'); }},
      product:{findMany:async ({where})=>{
        assert.equal(where.organizationId,'shop');
        return where.id.in.includes('p1')?[{id:'p1',name:'Latte',price:40000}]:[];
      }},
    };
  }
  const db={
    async $transaction(run) {
      let transactionData=structuredClone(data);
      const result=await run(makeTx(transactionData));
      data=transactionData;
      return result;
    },
  };
  return {db,data:()=>data,writes:()=>writeCount};
}

test('plan verifies a new recipe version and material edits against one baseline',async()=>{
  const f=fixture();
  const result=await inventoryWrite(f.db,admin,'adminPlan',{items:[material,recipe]});
  assert.match(result.text,/Đã lưu và kiểm tra 2 mục/);
  assert.match(result.text,/Latte · L · BOM v2/);
  assert.match(result.text,/Sữa đậu nành 120 ml, bỏ Sữa tươi/);
  assert.match(result.text,/giá vốn 180 đ\/ml, tồn tối thiểu 900 ml, nhà cung cấp Nhà cung cấp/);
  const [next,old]=f.data().recipes;
  assert.deepEqual(next.lines,recipe.lines);
  assert.equal(old.active,false);
  assert.deepEqual(old.lines,[{materialId:'coffee',qty:18},{materialId:'milk',qty:120}]);
  const soy=f.data().materials[2];
  assert.equal(soy.cost,180);
  assert.equal(soy.min,900);
  assert.equal(soy.supplierId,'supplier');
  assert.equal(soy.lots[0].qty,800);
  assert.equal(f.writes(),3);
});

test('stale inputs and invalid targets abort the entire plan before saving',async()=>{
  for(const invalid of [
    {...recipe,expectedPrice:90000},
    {...recipe,expectedCosts:{milk:999}},
    {...recipe,recipeId:'old'},
    {...recipe,lines:[{materialId:'unscoped',qty:1}]},
    {...material,before:{...material.before,min:0}},
    {...material,patch:{supplierId:'unscoped'}},
  ]) {
    const f=fixture();
    const previous=f.data();
    await assert.rejects(inventoryWrite(f.db,admin,'adminPlan',{
      items:[invalid.type==='recipe'?material:recipe,invalid],
    }),error=>Boolean(error.publicMessage));
    assert.equal(f.writes(),0);
    assert.deepEqual(f.data(),previous);
  }
});

test('failed reread cannot claim success and a non-admin cannot write',async()=>{
  const f=fixture({discardWrite:true});
  const previous=f.data();
  await assert.rejects(inventoryWrite(f.db,admin,'adminPlan',{items:[material,recipe]}),
    error=>error.status===409&&error.publicMessage.includes('Không xác minh được'));
  assert.equal(f.writes(),3);
  assert.deepEqual(f.data(),previous);
  await assert.rejects(inventoryWrite(f.db,{...admin,role:'CASHIER'},'adminPlan',{items:[recipe]}),
    error=>error.status===403);
});
