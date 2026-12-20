const assert = require('node:assert/strict');
const test = require('node:test');
const {randomUUID}=require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { inventoryWrite, inventoryReport } = require('./inventory');

test('BOM 2: ingredient to batch, pricing, invoice file, payment, count and audit', {
  skip: process.env.RUN_BOM_TESTS !== '1'
}, async()=>{
  const db=new PrismaClient();
  const rollback=new Error('rollback');
  try {
    await assert.rejects(db.$transaction(async tx=>{
      const {id:organizationId}=await tx.organization.create({data:{name:'Test BOM 2'}});
      const user=await tx.user.create({data:{name:'Kiểm thử',email:randomUUID()+'@example.invalid',password:'disabled',role:'ADMIN',organizationId}});
      const {id:sessionId}=await tx.posSession.create({data:{organizationId,openedById:user.id}});
      const category=await tx.productCategory.create({data:{name:'Cà phê',organizationId}});
      const {id:productId}=await tx.product.create({data:{organizationId,categoryId:category.id,name:'Bạc xỉu',price:35000}});
      const write=(action,r)=>inventoryWrite(tx,user,action,r);
      const report=()=>inventoryReport(tx,organizationId);
      await write('supplier',{name:'Nhà cung cấp mẫu'});
      const supplierId=(await report()).suppliers[0].id;
      for(const name of ['Sữa tươi','Sữa nền']) await write('material',{name,unit:'ml',supplierId,min:300});
      const [milk,base]=(await report()).materials;
      const materialId=milk.id;
      await write('allergens',{materialId,allergens:'Sữa'});
      await write('move',{materialId,kind:'IN',qty:1000,unitCost:25,supplierId});
      await write('move',{materialId,kind:'IN',qty:1000,unitCost:35,supplierId});
      await write('recipe',{materialId:base.id,batchYield:1000,lossPercent:20,lines:[{materialId,qty:1000}]});
      await write('move',{materialId:base.id,kind:'MAKE',qty:800});
      await write('recipe',{productId,lines:[{materialId:base.id,qty:200}]});
      const before=await report();
      assert.equal(before.materials[0].stock,1000);
      assert.equal(before.costing.dishes[0].currentCost,7500);
      const recipeId=before.costing.dishes[0].recipeId;
      await write('target',{recipeId,percent:20});
      const line=before.invoicing.receipts[0];
      await write('invoiceCreate',{number:'DEMO-001',issuedOn:'2026-01-01',dueOn:'2026-02-01',supplierId,
        lines:[{receiptId:line.id,qty:1000,unitCost:line.cost}],extra:0,
        file:{name:'test.pdf',mime:'application/pdf',base64:Buffer.from('%PDF-1.4 Test').toString('base64')}});
      const id=(await report()).invoicing.invoices[0].id;
      const [file]=await tx.$queryRaw`SELECT content FROM "BomInvoiceFile" WHERE id=${id} AND "organizationId"=${organizationId}`;
      assert.equal(Buffer.from(file.content).toString(),'%PDF-1.4 Test');
      await write('invoiceReconcile',{id});
      await write('invoicePay',{id,amount:5000,paymentId:randomUUID()});
      await write('move',{materialId,kind:'COUNT',qty:990,sessionId,reason:'Đếm cuối ca'});
      const result=await report();
      assert.equal(result.invoicing.invoices[0].balance,line.cost*1000-5000);
      assert.equal(result.materials[0].stock,1000);
      assert.equal(result.costing.dishes[0].overTarget,true);
      assert.equal(result.audit.reviews[0].sessionId,sessionId);
      await write('reviewCount',{id:result.audit.reviews[0].id,decision:'approve',note:'Đã đếm lại'});
      const final=await report();
      assert.equal(final.audit.rows[0].lossValue,300);
      assert.equal(final.materials[0].stock,990);
      throw rollback;
    },{timeout:60000}),error=>error===rollback);
  }finally{await db.$disconnect();}
});
