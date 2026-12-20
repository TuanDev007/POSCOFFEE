const test=require('node:test');
const assert=require('node:assert/strict');
const {preview,confirm}=require('./priceHistory');

const admin={id:'a',organizationId:'cafe',role:'ADMIN'};
const item={productId:'p',expectedPrice:42000,price:29000};
function shop(){
  const rows=[{id:'p',name:'Americano',price:42000}];
  const logs=[];
  const client={
    product:{
      findMany:async ({where})=>where.organizationId==='cafe'&&where.isActive?rows:[],
      updateMany:async ({where,data})=>{
        const row=rows.find(p=>p.id===where.id&&p.price===where.price&&p.name===where.name);
        if(row)row.price=data.price;
        return {count:row?1:0};
      }
    },
    menuPriceChange:{create:async({data})=>logs.push(data)}
  };
  return {...client,rows,logs,$transaction:fn=>fn(client)};
}

test('menu price draft binds the owner and saves once with the original price',async()=>{
  const db=shop();
  const {token}=await preview(db,admin,[item]);
  assert.equal(db.rows[0].price,42000);
  await assert.rejects(confirm(db,{...admin,id:'b'},token),{status:403});
  await confirm(db,admin,token);
  assert.equal(db.rows[0].price,29000);
  assert.deepEqual(db.logs[0].items,[{...item,name:'Americano'}]);
  await assert.rejects(confirm(db,admin,token),{status:409});
  const reverse=await preview(db,admin,[{...item,expectedPrice:29000,price:42000}]);
  await confirm(db,admin,reverse.token);
  assert.equal(db.rows[0].price,42000);
  assert.equal(db.logs.length,2);
});

test('menu prices reject stale, invalid, duplicate and cross-shop changes',async()=>{
  const db=shop();
  await assert.rejects(preview(db,{...admin,role:'WAITER'},[item]),{status:403});
  await assert.rejects(preview(db,{...admin,organizationId:'other'},[item]),{status:409});
  for(const changes of [[item,item],[{...item,price:0}],[{...item,price:29.5}],[]]){
    await assert.rejects(preview(db,admin,changes),{status:400});
  }
  const {token}=await preview(db,admin,[item]);
  db.rows[0].price=40000;
  await assert.rejects(confirm(db,admin,token),{status:409});
  assert.equal(db.logs.length,0);
  assert.equal(db.rows[0].price,40000);
});
