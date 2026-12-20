const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { PrismaClient } = require('@prisma/client');
const { inventoryWrite, inventoryReport, availability, checkStock, syncOrder } = require('./inventory');

test('BOM preserves tenant stock through receipts, preparation, cancellation and payment', {
  skip: process.env.RUN_BOM_TESTS !== '1',
}, async () => {
  const db = new PrismaClient();
  const rollback = new Error('Roll back BOM fixtures');
  const organizationId = randomUUID();
  try {
    await assert.rejects(db.$transaction(async tx => {
      await tx.organization.create({ data: { id: organizationId, name: 'BOM integration test' } });
      const admin = await tx.user.create({ data: {
        name: 'Test', email: `${organizationId}@example.invalid`, password: 'non-login-fixture', role: 'ADMIN',
        organizationId,
      } });
      const category = await tx.productCategory.create({ data: { name: 'Drinks', organizationId } });
      const product = await tx.product.create({ data: {
        name: 'Coffee', categoryId: category.id, organizationId, price: 10000,
      } });
      const session = await tx.posSession.create({ data: { openedById: admin.id, organizationId } });
      const write = (action, input) => inventoryWrite(tx, admin, action, input);
      const report = () => inventoryReport(tx, organizationId);
      const addOrder = (quantity, withTicket = true) => tx.order.create({ data: {
        organizationId, sessionId: session.id, createdById: admin.id, orderNumber: randomUUID(),
        subtotal: 10000 * quantity, discountAmount: 1000 * quantity, total: 9000 * quantity,
        lines: { create: { productId: product.id, quantity, unitPrice: 10000, lineTotal: 10000 * quantity } },
        ...(withTicket ? { kdsTicket: { create: {} } } : {}),
      } });
      const event = (order, action) => syncOrder(tx, order.id, action, admin.name);

      await write('material', { name: 'Coffee beans', unit: 'g', buyUnit: 'kg', factor: 1000, min: 100 });
      const stock = async () => (await report()).materials[0];
      const materialId = (await stock()).id;
      await write('supplier', { name: 'Test roaster' });
      const supplierId = (await report()).suppliers[0].id;
      await write('receipt', { lines: [
        { materialId, qty: 1, unitCost: 100000, buy: true, supplierId, lot: 'No expiry' },
        { materialId, qty: 100, unitCost: 210, supplierId, lot: 'Near expiry', expiry: '2099-01-01' },
      ] });
      assert.equal((await stock()).stock, 1100);
      assert.equal((await stock()).cost, 110);
      await write('recipe', { productId: product.id, lines: [{ materialId, qty: 25 }] });
      await write('recipe', { productId: product.id, lines: [{ materialId, qty: 50 }] });
      const { recipes } = await report();
      assert.deepEqual(recipes.map(({ version, active }) => [version, active]), [[2, true], [1, false]]);
      assert.equal((await availability(tx, organizationId))[0].available, 22);
      assert.deepEqual(await availability(tx, randomUUID()), []);
      await assert.rejects(checkStock(tx, organizationId, { lines: [
        { productId: product.id, quantity: 15 }, { productId: product.id, quantity: 8 },
      ] }), { status: 409 });

      const released = await addOrder(2);
      await event(released, 'SEND');
      assert.equal((await stock()).available, 1000);
      assert.equal((await stock()).lots.find(lot => lot.code === 'Near expiry').reserved, 100);
      await event(released, 'CANCEL');
      assert.equal((await stock()).available, 1100);

      const prepared = await addOrder(2);
      await event(prepared, 'SEND');
      await event(prepared, 'START');
      await event(prepared, 'COMPLETE');
      assert.equal((await stock()).stock, 1000);
      assert.equal((await stock()).reserved, 0);
      await event(prepared, 'CANCEL');
      await event(prepared, 'CANCEL');
      assert.equal((await stock()).stock, 1000);
      assert.equal((await report()).summary.waste, 11000);

      const direct = await addOrder(2, false);
      await event(direct, 'PAY');
      await event(direct, 'PAY');
      assert.equal((await stock()).stock, 900);
      assert.deepEqual((await report()).sales, [
        { productId: product.id, variant: '', qty: 2, revenue: 18000, cost: 11000 },
      ]);
      await assert.rejects(inventoryWrite(tx, {...admin,role:'WAITER'}, 'move', {}), {status:403});
      await write('material', {name:'Espresso',unit:'ml'});
      const semi = (await report()).materials[1].id;
      await write('recipe',{materialId:semi,lines:[{materialId,qty:0.5}]});
      await assert.rejects(write('recipe',{materialId,lines:[{materialId:semi,qty:1}]}),{status:400});
      await write('move',{kind:'MAKE',materialId:semi,qty:100});
      assert.equal((await stock()).stock,850);
      assert.equal((await report()).materials[1].cost,55);
      await write('recipe',{productId:product.id,variant:'L',lines:[{materialId:semi,qty:50}]});
      const large = {productId:product.id,note:'[BOM:L] ít đá',quantity:2};
      await checkStock(tx,organizationId,{lines:[large]});
      await assert.rejects(checkStock(tx,organizationId,{lines:[{...large,quantity:3}]}),{status:409});
      await write('move',{kind:'OUT',materialId:semi,qty:5});
      await write('move',{kind:'COUNT',materialId:semi,qty:90});
      const review=(await report()).audit.reviews[0];
      assert.equal(review.status,'pending');
      assert.equal(review.expected,95);
      await write('reviewCount',{id:review.id,decision:'approve',note:'Đã kiểm tra'});
      await assert.rejects(write('reviewCount',{id:review.id,decision:'approve',note:'Lặp'}),{status:409});
      assert.equal((await report()).summary.waste,11275);
      const {prepare} = require('./ai/assistant');
      const config = {organizationId,enabled:true,secret:'fixture'};
      const ask = message => prepare(tx,config,{scope:'admin',message},admin);
      const analysis = await ask('Kho còn gì, giá vốn và hao hụt bao nhiêu?');
      const snapshot = JSON.parse(analysis.prompt).snapshot;
      assert.equal(snapshot.sales[0].grossMargin,7000);
      assert.equal(snapshot.recipes.find(r=>r.variant==='L').cost,2750);
      assert.equal(snapshot.waste.length,2);
      const draft = await ask('Ghi hao hụt 10 ml nguyên liệu Espresso');
      const result = await draft.parse(JSON.stringify({adminAction:{kind:'stockWaste',args:{materialName:'Espresso',qty:10,reason:'Đổ'}}}));
      assert.equal((await report()).materials[1].stock,90);
      await tx.aiSettings.create({data:{organizationId}});
      const actions = require('./ai/adminActions').confirmations({$transaction:run=>run(tx)});
      const {fields,kind,token} = actions.issue(admin,result).actionDraft;
      const payload = {kind,token,confirmed:true,values:Object.fromEntries(fields.map(f=>[f.name,f.value]))};
      await assert.rejects(actions.commit({...admin,id:randomUUID()},payload),{status:403});
      await assert.rejects(actions.commit(admin,{...payload,confirmed:false}),{status:400});
      await actions.commit(admin,payload);
      await assert.rejects(actions.commit(admin,payload),{status:409});
      assert.equal((await report()).materials[1].stock,80);
      const question = {scope:'pos',inventoryKitchen:true,message:'Định lượng Coffee?'};
      const kds = await prepare(tx,config,question,admin);
      assert.match(kds.prompt,/Coffee beans/);
      const staff = await prepare(tx,config,question,{...admin,role:'WAITER'});
      assert.doesNotMatch(staff.prompt,/Coffee beans/);
      assert.equal(JSON.parse(staff.prompt).recipes.find(r=>r.variant==='L').available,1);
      const prepaid = await addOrder(1);
      await event(prepaid,'SEND');
      await event(prepaid,'PAY');
      assert.equal((await stock()).reserved,50);
      await event(prepaid,'START');
      await event(prepaid,'COMPLETE');
      assert.equal((await stock()).reserved,0);
      assert.equal((await stock()).stock,800);
      assert.equal((await report()).sales[0].revenue,27000);
      assert.equal((await stock()).dailyUse,roundDaily(300));
      function roundDaily(qty) { return Math.round(qty/14*1e6)/1e6; }
      const latte=await tx.product.create({data:{organizationId,name:'Latte',categoryId:category.id,price:35000}});
      const draftBody={productId:latte.id,productName:latte.name,lines:[
        {name:'Coffee beans',unit:'g',qty:18},{name:'Milk',unit:'ml',qty:150}
      ]};
      await write('draft',draftBody);
      assert.equal((await report()).materials.length,2);
      assert.equal((await report()).drafts.length,1);
      await assert.rejects(write('approve',{...draftBody,revision:1}),{status:400});
      await assert.rejects(write('approve',{...draftBody,confirmed:true}),{status:409});
      await write('approve',{...draftBody,revision:1,confirmed:true});
      const approved=await report();
      assert.equal(approved.materials.length,3);
      assert.equal(approved.materials[2].stock,0);
      assert.equal(approved.materials[2].factor,1000);
      assert.equal(approved.drafts.length,0);
      assert.equal(approved.recipes[0].available,0);
      await assert.rejects(write('approve',{...draftBody,confirmed:true}),{status:409});
      const edit=await ask('Sửa lại định lượng BOM Latte còn 125 ml Milk');
      const change=await edit.parse(JSON.stringify({adminAction:{kind:'stockRecipeEdit',args:{
        productName:'Latte',variant:'',lines:[{materialName:'Milk',unit:'ml',qty:125}]
      }}}));
      const issue=()=>{
        const draft=actions.issue(admin,change).actionDraft;
        return {kind:draft.kind,token:draft.token,confirmed:true,values:{qty0:draft.fields[0].value,
          productId:product.id,material0:materialId}};
      };
      const first=issue(), stale=issue();
      assert.equal((await report()).recipes[0].lines[1].qty,150);
      await actions.commit(admin,first);
      const changed=await report();
      assert.equal(changed.recipes[0].productId,latte.id);
      assert.equal(changed.recipes[0].version,2);
      assert.deepEqual(changed.recipes[0].lines.map(l=>[l.name,l.qty]),[['Coffee beans',18],['Milk',125]]);
      assert.equal(changed.recipes[1].active,false);
      assert.equal(changed.recipes[1].lines[1].qty,150);
      assert.deepEqual(changed.movements,approved.movements);
      await assert.rejects(actions.commit(admin,stale),{status:409});
      await assert.rejects(actions.commit(admin,first),{status:409});
      const currentLatte=changed.recipes[0];
      const milk=changed.materials.find(item=>item.name==='Milk');
      const plan={items:[
        {type:'recipe',recipeId:currentLatte.id,expectedPrice:35000,
          expectedCosts:{[milk.id]:milk.cost},
          lines:currentLatte.lines.map(line=>({materialId:line.materialId,qty:line.name==='Milk'?120:line.qty}))},
        {type:'material',materialId:milk.id,before:{min:milk.min},patch:{min:300}},
      ]};
      const savedPlan=await write('adminPlan',plan);
      assert.match(savedPlan.text,/Đã lưu và kiểm tra 2 mục/);
      const verified=await report();
      assert.equal(verified.recipes[0].version,3);
      assert.deepEqual(verified.recipes[0].lines.map(line=>[line.name,line.qty]),[['Coffee beans',18],['Milk',120]]);
      assert.equal(verified.materials.find(item=>item.id===milk.id).min,300);
      assert.deepEqual(verified.movements,changed.movements);
      await assert.rejects(write('adminPlan',plan),{status:409});
      const mixed=await ask('Sửa BOM Latte, bỏ Milk, đổi giá nhập Milk thành 30000 đồng/lít và tồn tối thiểu 2 lít');
      const response=await mixed.parse(JSON.stringify({adminAction:{kind:'stockPlan',args:{items:[
        {type:'recipe',productName:'Latte',variant:'',lines:[{op:'remove',materialName:'Milk'}]},
        {type:'material',materialName:'Milk',unit:milk.buyUnit,cost:30000,min:2}
      ]}}}));
      const d=actions.issue(admin,response).actionDraft;
      assert.equal(d.snapshot,undefined);
      const values=Object.fromEntries(d.fields.map(f=>[f.name,f.value]));
      const payloadPlan={kind:d.kind,token:d.token,confirmed:true,values};
      await assert.rejects(actions.commit(admin,{...payloadPlan,values:{}}),{status:400});
      assert.equal((await report()).recipes[0].version,3);
      const saved=await actions.commit(admin,payloadPlan);
      assert.match(saved.text,/Milk/);
      const final=await report();
      assert.deepEqual(final.recipes[0].lines.map(l=>l.name),['Coffee beans']);
      assert.equal(final.materials.find(x=>x.id===milk.id).cost,30);
      assert.equal(final.materials.find(x=>x.id===milk.id).min,2000);
      assert.deepEqual(final.movements,changed.movements);
      await assert.rejects(actions.commit(admin,payloadPlan),{status:409});
      throw rollback;
    }, { timeout: 20000 }), error => error === rollback);
    assert.equal(await db.organization.count({ where: { id: organizationId } }), 0);
  } finally {
    await db.$disconnect();
  }
});
