const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { inventoryReport, inventoryWrite } = require('./inventory');

test('BOM HTTP: concurrent checkout and recipe revisions', {
  skip: process.env.RUN_BOM_TESTS !== '1',
}, async t => {
  // Independent commits are required to reproduce a PostgreSQL serialization failure.
  const url = new URL(process.env.DATABASE_URL);
  assert.equal(url.hostname, '127.0.0.1');
  const schema = 'bom_test_' + randomUUID().replaceAll('-', '');
  url.searchParams.set('schema', schema);
  const database = new PrismaClient();
  const original = process.env.DATABASE_URL;
  const secret = process.env.JWT_SECRET;
  let db, server;
  await database.$executeRawUnsafe('CREATE SCHEMA ' + schema);
  t.after(async () => {
    server?.close();
    await db?.$disconnect();
    process.env.DATABASE_URL = original;
    if (secret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = secret;
    await database.$executeRawUnsafe('DROP SCHEMA ' + schema + ' CASCADE');
    await database.$disconnect();
  });
  process.env.DATABASE_URL = url.href;
  process.env.JWT_SECRET = randomUUID();
  execFileSync(process.execPath, [require.resolve('prisma'), 'db', 'push', '--skip-generate'], {
    cwd: path.resolve(__dirname, '../..'), stdio: 'pipe', timeout: 30000,
  });
  db = require('../models/db');
  const [current] = await db.$queryRawUnsafe('SELECT current_schema() AS name');
  assert.equal(current.name, schema);
  const {id:organizationId} = await db.organization.create({data:{name:'Test BOM'}});
  const admin = await db.user.create({data:{
    name:'Cashier', organizationId, role:'ADMIN', email:'test@example.invalid', password:'disabled',
  }});
  const category = await db.productCategory.create({data:{organizationId,name:'Coffee'}});
  const product = await db.product.create({data:{organizationId,name:'Espresso',price:10000,categoryId:category.id}});
  const session = await db.posSession.create({data:{organizationId,openedById:admin.id}});
  const order = () => db.order.create({data:{
    organizationId, sessionId:session.id, createdById:admin.id, orderNumber:randomUUID(),
    subtotal:10000, total:10000,
    lines:{create:{productId:product.id,quantity:1,unitPrice:10000,lineTotal:10000}},
  }});
  const write = (action,data) => inventoryWrite(db,admin,action,data);
  const report = () => inventoryReport(db,organizationId);
  await write('material',{name:'Beans',unit:'g'});
  const materialId = (await report()).materials[0].id;
  const recipe = qty => write('recipe',{productId:product.id,lines:[{materialId,qty}]});
  await recipe(18);
  await write('move',{kind:'IN',materialId,qty:18,unitCost:250});

  // Both first attempts must see the same committed stock, even on a slow machine.
  let release, attempts = 0;
  const ready = new Promise(resolve => { release = resolve; });
  const concurrent = {
    user: db.user,
    $transaction: (fn,options) => db.$transaction(async tx => {
      await tx.stockBook.count();
      if (++attempts === 2) release();
      await ready;
      return fn(tx);
    },options),
  };
  const express = require('express');
  const app = express();
  app.use(express.json());
  const events = [];
  app.set('io',{to:()=>({emit:event=>events.push(event)})});
  const routes = require('../routes/orders');
  app.use('/race', routes.createRouter(concurrent));
  app.use('/orders', routes);
  app.use('/inventory',require('../routes/inventory'));
  app.use('/kds',require('../routes/kds'));
  server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const token = require('jsonwebtoken').sign({id:admin.id,role:admin.role,organizationId},process.env.JWT_SECRET,{expiresIn:60});
  const request = async (route,body={},method='PUT') => {
    const res = await fetch('http://127.0.0.1:'+server.address().port+route,{
      method,headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body),
    });
    return {...await res.json(),http:res.status};
  };
  const orders = await Promise.all([order(),order()]);
  const results = await Promise.all(orders.map(o=>request('/race/'+o.id+'/send-kitchen')));
  const win = results.findIndex(r=>r.http===200);
  const id = orders[win].id;
  const check = (orderId,quantity=1) => request('/inventory/check',{
    orderId,lines:[{productId:product.id,quantity}],
  },'POST');

  await t.test('inventory routes cannot commit an AI plan without a draft confirmation',async()=>{
    const before=await report();
    const response=await request('/inventory/adminPlan',{items:[
      {type:'material',materialId,before:{min:0},patch:{min:100}},
    ]},'POST');
    assert.equal(response.http,403);
    assert.match(response.error,/xác nhận bản nháp/);
    assert.equal((await report()).materials[0].min,before.materials[0].min);
  });
  await t.test('last portion is reserved once and the losing transaction reports shortage',async()=>{
    assert.deepEqual(results.map(r=>r.http).sort(),[200,409]);
    assert.match(results[1-win].error,/Không đủ Beans/);
    assert.equal(await db.kdsTicket.count(),1);
    assert.deepEqual(events,['new-order']);
    assert.equal((await report()).materials[0].reserved,18);
    assert.equal((await db.order.findUnique({where:{id:orders[1-win].id}})).status,'DRAFT');
  });
  await t.test('held order uses its original 18 g through POS check, payment and KDS',async()=>{
    await recipe(20);
    assert.equal((await check(id)).http,200);
    assert.equal((await check(id,2)).http,409);
    assert.equal((await check(orders[1-win].id)).http,409);
    const edit = quantity => request('/orders/'+id,{lines:[{productId:product.id,quantity}]});
    assert.equal((await edit(2)).http,409);
    assert.equal((await report()).materials[0].reserved,18);
    await write('move',{kind:'IN',materialId,qty:18,unitCost:250});
    assert.equal((await check(id,2)).http,200);
    assert.equal((await edit(2)).http,200);
    assert.equal((await report()).materials[0].reserved,36);
    assert.equal((await edit(1)).http,200);
    assert.equal((await report()).materials[0].reserved,18);
    assert.match((await check(orders[1-win].id)).error,/Thiếu 2 g/);
    const pay = () => request('/orders/'+id+'/pay',{paymentMethod:'CASH'});
    const paid = await Promise.all([pay(),pay()]);
    assert.deepEqual(paid.map(r=>r.http).sort(),[200,409]);
    assert.equal(events.filter(name=>name==='order-paid').length,1);
    const ticket = await db.kdsTicket.findUniqueOrThrow({where:{orderId:id}});
    for (const stage of ['PREPARING','COMPLETED']) {
      assert.equal((await request('/kds/tickets/'+ticket.id+'/stage',{stage})).http,200);
    }
    const after = await report();
    assert.equal(after.materials[0].stock,18);
    assert.equal(after.materials[0].reserved,0);
    assert.equal(after.sales[0].cost,4500);
    assert.equal(await db.payment.count(),1);
    assert.equal(after.movements.filter(m=>m.kind==='SALE').length,1);
    assert.match((await check(orders[1-win].id)).error,/Thiếu 2 g/);
  });
});
