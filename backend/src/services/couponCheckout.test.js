const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {once} = require('node:events');

test('coupon validation, draft, payment and repeat customer respect the same conditions', {skip:!process.env.AI_TEST_DB},async()=>{
  assert.equal(new URL(process.env.DATABASE_URL).hostname,'127.0.0.1');
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient();
  const express = require('express');
  const jwt = require('jsonwebtoken');
  process.env.JWT_SECRET = randomUUID();
  const rollback = Error('rollback');
  try {
    await db.$transaction(async tx=>{
      const {id:organizationId}=await tx.organization.create({data:{name:'Coupon test'}});
      const {id}=await tx.user.create({data:{organizationId,role:'ADMIN',name:'Tester',email:randomUUID()+'@example.invalid',password:'unused'}});
      const token=jwt.sign({id,organizationId,role:'ADMIN'},process.env.JWT_SECRET);
      const session=await tx.posSession.create({data:{organizationId,openedById:id}});
      const customer=await tx.customer.create({data:{name:'Test'}});
      const category=await tx.productCategory.create({data:{organizationId,name:'Cà phê'}});
      const product=await tx.product.create({data:{organizationId,categoryId:category.id,name:'Latte',unitOfMeasure:'ly',price:50000,tax:0}});
      await tx.promotion.create({data:{organizationId,name:'Auto',applyTo:'ORDER',minOrderAmount:50000,discountType:'FIXED',discountValue:5000}});
      const app=express();
      app.use(express.json());
      const client={...tx,$transaction:fn=>fn(tx)};
      app.use('/coupons',require('../routes/coupons').createRouter(client));
      app.use('/orders',require('../routes/orders').createRouter(client));
      const server=app.listen(0,'127.0.0.1');
      await once(server,'listening');
      const call=async(path,body,status=200,method='POST')=>{
        const response=await fetch('http://127.0.0.1:'+server.address().port+path,{method,headers:{
          Authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
        const value=await response.json();
        assert.equal(response.status,status,JSON.stringify(value));
        return value;
      };
      try {
        const code='TESTSV';
        const conditions={firstOrderOnly:true,studentOnly:true,combo:[{productId:product.id,quantity:2}],maxDiscountPercent:15};
        const coupon=await call('/coupons',{code,conditions,discountType:'PERCENTAGE',discountValue:15},201);
        const lines=['Ít đá','Nóng'].map(note=>({productId:product.id,quantity:1,note}));
        const cart={lines,customerIds:[customer.id],studentVerified:true};
        await call('/coupons/validate',{...cart,code,studentVerified:false},400);
        await call('/coupons/validate',{...cart,code,lines:lines.slice(0,1)},400);
        const checked=await call('/coupons/validate',{...cart,code});
        assert.equal(checked.couponDiscount,10000);
        assert.equal(checked.discountAmount,15000);
        const draft=await call('/orders',{...cart,sessionId:session.id,couponCode:code},201);
        assert.equal(Number(draft.total),85000);
        const pay=status=>call('/orders/'+draft.id+'/pay',{paymentMethod:'CASH'},status,'PUT');
        await call('/coupons/'+coupon.id,{isActive:false},200,'PUT');
        await pay(404);
        await call('/coupons/'+coupon.id,{isActive:true},200,'PUT');
        assert.equal((await pay(200)).status,'PAID');
        await pay(409);
        await call('/coupons/validate',{...cart,code},400);
      } finally { server.close(); }
      throw rollback;
    },{timeout:30000});
  } catch(e) { if(e!==rollback) throw e; }
  finally {await db.$disconnect();}
});
