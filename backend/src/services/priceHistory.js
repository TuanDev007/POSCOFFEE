const {randomUUID}=require('node:crypto');
const drafts=new Map();
function check(ok,publicMessage,status=400){
  if(!ok)throw Object.assign(new Error(publicMessage),{status,publicMessage});
}
function authorize(user){
  check(user?.role==='ADMIN'&&user.organizationId&&user.id&&user.isActive!==false,'Cần quyền quản trị.',403);
}
async function validate(db,user,items){
  authorize(user);
  check(Array.isArray(items)&&items.length>0&&items.length<=200,'Chọn từ 1 đến 200 món.');
  const ids=new Set();
  for(const item of items){
    check(typeof item?.productId==='string'&&!ids.has(item.productId)&&Number.isSafeInteger(item.price)&&
      item.price>0&&item.price<=99999999999&&Number.isFinite(item.expectedPrice)&&item.expectedPrice>=0&&
      item.price!==item.expectedPrice,'Giá mới phải là số đồng nguyên dương, khác giá cũ và mỗi món chỉ xuất hiện một lần.');
    ids.add(item.productId);
  }
  const rows=await db.product.findMany({where:{organizationId:user.organizationId,isActive:true,id:{in:[...ids]}},
    select:{id:true,name:true,price:true}});
  const products=new Map(rows.map(row=>[row.id,row]));
  return items.map(({productId,price,expectedPrice,name})=>{
    const row=products.get(productId);
    check(row&&Number(row.price)===expectedPrice&&(!name||row.name===name),'Món hoặc giá đã thay đổi. Hãy tải lại bảng giá.',409);
    return {productId,name:row.name,expectedPrice,price};
  });
}
// Caller owns the transaction, including when confirmed through the AI assistant.
async function apply(tx,user,items){
  authorize(user);
  check(!tx.$transaction,'Cần giao dịch để cập nhật bảng giá.');
  const organizationId=user.organizationId;
  const changes=await validate(tx,user,items);
  for(const item of [...changes].sort((a,b)=>a.productId.localeCompare(b.productId))){
    const result=await tx.product.updateMany({where:{organizationId,id:item.productId,isActive:true,
      name:item.name,price:item.expectedPrice},data:{price:item.price}});
    check(result.count===1,'Giá đã thay đổi. Hãy lập lại bản duyệt.',409);
  }
  await tx.menuPriceChange.create({data:{organizationId,actorId:user.id,items:changes}});
  return {text:'Đã cập nhật giá bán của '+changes.length+' món.'};
}
async function preview(db,user,items){
  const changes=await validate(db,user,items);
  const now=Date.now(),token=randomUUID();
  for(const [key,d] of drafts)if(d.expires<=now)drafts.delete(key);
  check(drafts.size<1000,'Đang có quá nhiều bản duyệt. Vui lòng thử lại sau.',429);
  drafts.set(token,{items:changes,userId:user.id,org:user.organizationId,expires:now+600000});
  return {token,items:changes};
}
async function confirm(db,user,token){
  authorize(user);
  const d=drafts.get(token);
  check(d&&d.expires>Date.now(),'Bản duyệt đã hết hạn hoặc đã lưu.',409);
  check(d.org===user.organizationId&&d.userId===user.id,'Bản duyệt của tài khoản khác.',403);
  drafts.delete(token);
  return db.$transaction(tx=>apply(tx,user,d.items),{timeout:15000});
}
function history(db,organizationId){
  return db.menuPriceChange.findMany({where:{organizationId},orderBy:[{date:'desc'},{id:'desc'}],take:50,
    select:{id:true,date:true,items:true}});
}
module.exports={apply,preview,confirm,history};
