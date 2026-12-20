const { inventoryWrite,inventoryReport,availability,checkStock }=require('../services/inventory');
const db=require('../models/db');
const send=fn=>async(req,res,next)=>{
  try {res.json(await fn(req.user.organizationId,req));} catch(error){next(error);}
};

const loadUser = async (req,res,next)=>{
  try {
    const user=await db.user.findUnique({where:{id:req.user.id},select:{id:true,role:true,isActive:true,organizationId:true,name:true}});
    if(!user?.isActive||user.organizationId!==req.user.organizationId) return res.status(403).json({error:'Tài khoản không hợp lệ.'});
    req.user=user;
    res.set('Cache-Control','no-store');
    next();
  } catch(error){ next(error); }
};

const getAvailability = send((org,req)=>availability(db,org).then(rows=>req.user.role==='WAITER'
  ?rows.map(({productId,variant,available})=>({productId,variant,available})):rows));

const postCheck = send((org,req)=>checkStock(db,org,req.body));

const list = send(async org=>{
  const [report,history]=await Promise.all([inventoryReport(db,org,{estimates:true}),pricing.history(db,org)]);
  report.bom5.history=history;
  return report;
});

const postAction = send((_,req)=>{
  const {action}=req.params;
  if(action==='adminPlan') throw Object.assign(new Error('Cần xác nhận bản nháp trong Trợ lý quản trị.'),{
    status:403,publicMessage:'Cần xác nhận bản nháp trong Trợ lý quản trị.',
  });
  return inventoryWrite(db,req.user,action,req.body);
});

const handleError = (err,req,res,next)=>{
  if(res.headersSent) return next(err);
  res.status(err.status||500).json({error:err.publicMessage||'Không xử lý được kho. Vui lòng tải lại.'});
};

const pricing=require('../services/priceHistory');
const previewPrices=send((_,req)=>pricing.preview(db,req.user,req.body?.items));
const confirmPrices=send((_,req)=>pricing.confirm(db,req.user,req.body?.token));
const getReport=send(async(org,req)=>{
  const data=await inventoryReport(db,org);
  return require('../services/warehouseReport').report(db,org,req.query,data);
});
module.exports = { loadUser, getAvailability, postCheck, list, postAction, handleError, previewPrices, confirmPrices, getReport };
