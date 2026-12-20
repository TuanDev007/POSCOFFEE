const { randomUUID: uuid } = require('node:crypto');
const audit = require('./bomAudit');
const invoices = require('./bomInvoices');
const costs = require('./bomCosts');
const adminPlan = require('./inventoryPlan');
const store = require('./inventoryStore');
const round = n => Math.round(n * 1e6) / 1e6;
const sum = (rows, fn) => round(rows.reduce((n,r) => n + fn(r),0));
function requireValue(ok, message, status=400) {
  if (!ok) throw Object.assign(new Error(message), {status,publicMessage:message});
}
function num(x, min=0) {
  const n = Number(x);
  requireValue((typeof x==='number'||typeof x==='string'&&x.trim()) && Number.isFinite(n) && n>=min && n<=1e12,'Số lượng hoặc đơn giá không hợp lệ.');
  return round(n);
}
function str(x,max=100) {
  const v = String(x??'').trim();
  requireValue(v.length<=max,'Nội dung quá dài.');
  return v;
}
const today = () => new Date(Date.now()+7*3600000).toISOString().slice(0,10);
async function read(db,org,lock=false,includeExtras=true) {
  if(lock) {
    await db.$queryRaw`SELECT id FROM "Organization" WHERE id=${org} FOR UPDATE`;
  }
  const book = await store.readBook(db, org, { includeExtras });
  return {...book,org,log:[],date:today()};
}
async function save(db,b) {
  await store.saveBook(db, b);
}
const activeLots=(m,date)=>m.lots.filter(l=>!l.expiry || l.expiry>=date);
function available(m,date) {
  return sum(activeLots(m,date),l=>l.qty-l.reserved);
}
function find(rows,id) {
  const r=rows.find(x=>x.id===id);
  requireValue(r,'Không tìm thấy dữ liệu trong kho của quán.',404);
  return r;
}
function log(b,m,l,kind,qty,reason='',cost=m.cost) {
  b.log.push({id:uuid(),materialId:m.id,lot:l.code,lotId:l.id,supplierId:l.supplierId,kind,qty:round(qty),cost,reason,actor:b.actor,orderId:b.orderId});
}
// FEFO physical picking; weighted average valuation.
function take(b,m,qty,kind,reason,lotId) {
  const reserve=kind==='RESERVE';
  const lots=['WASTE','COUNT'].includes(kind)?m.lots:activeLots(m,b.date);
  const picked=[];
  for(const l of lots) {
    if(lotId && lotId!==l.id) continue;
    const n=Math.min(qty,round(l.qty-l.reserved));
    if(n<=0) continue;
    if(reserve) l.reserved=round(l.reserved+n);
    else l.qty=round(l.qty-n);
    log(b,m,l,kind,-n,reason);
    picked.push({lotId:l.id,qty:n,materialId:m.id});
    qty=round(qty-n);
    if(!qty) break;
  }
  requireValue(!qty,'Không đủ '+m.name+' khả dụng. Thiếu '+qty+' '+m.unit+'.',409);
  return picked;
}
function receive(b,m,r,kind,qty,cost,reason) {
  const expiry=str(r.expiry);
  if(expiry) requireValue(/^\d{4}-\d{2}-\d{2}$/.test(expiry)&&Number.isFinite(Date.parse(expiry))&&new Date(expiry).toISOString().startsWith(expiry)&&expiry>=b.date,'Hạn sử dụng không hợp lệ.');
  const supplierId=r.supplierId||null;
  if(supplierId) find(b.suppliers,supplierId);
  const stock=sum(m.lots,l=>l.qty);
  m.cost=round((stock*m.cost+qty*cost)/(stock+qty));
  const existing=r.lotId && kind==='COUNT' && find(m.lots,r.lotId);
  const id=uuid();
  const l=existing||{id,qty:0,reserved:0,code:str(r.lot)||id.slice(0,8),expiry,cost,supplierId};
  l.qty=round(l.qty+qty);
  if(!existing) m.lots.push(l);
  m.lots.sort((a,c)=>(a.expiry||'9999').localeCompare(c.expiry||'9999'));
  log(b,m,l,kind,qty,reason,cost);
}
function move(b,r) {
  const m=find(b.materials,r.materialId), kind=r.kind, reason=str(r.reason,300);
  const factor=kind==='IN'&&r.buy===true?m.factor:1;
  const qty=num(num(r.qty)*factor,kind==='COUNT'?0:0.000001);
  if(kind==='IN') return receive(b,m,r,kind,qty,round(num(r.unitCost)/factor),reason);
  if(kind==='MAKE'){
    const recipe=b.recipes.find(x=>x.active&&x.materialId===m.id);
    requireValue(recipe,'Chưa có công thức bán thành phẩm.');
    const cost=sum(recipe.lines,line=>{
      const input=find(b.materials,line.materialId);
      const used=num(line.qty*qty,0.000001);
      take(b,input,used,'CONSUME','Sản xuất '+m.name);
      return input.cost*used;
    });
    return receive(b,m,r,kind,qty,round(cost/qty),reason);
  }
  if(kind==='COUNT'){
    const old=r.lotId?find(m.lots,r.lotId).qty:sum(m.lots,l=>l.qty);
    const diff=round(qty-old);
    const note='Kiểm kê '+old+' → '+qty+' '+reason;
    if(diff>0) return receive(b,m,r,kind,diff,m.cost,note);
    if(!diff) return log(b,m,{code:''},kind,0,note);
    return take(b,m,-diff,kind,note,r.lotId);
  }
  requireValue(['OUT','WASTE'].includes(kind),'Loại phiếu không hợp lệ.');
  take(b,m,qty,kind,reason,r.lotId);
}
function recipe(b,r) {
  const productId=r.productId||null, materialId=r.materialId||null, variant=str(r.variant,50);
  requireValue(Boolean(productId)!==Boolean(materialId)&&!/[\[\]\n]/.test(variant)&&(!materialId||!variant),'Kiểm tra sản phẩm và biến thể.');
  if(materialId) find(b.materials,materialId);
  requireValue(Array.isArray(r.lines)&&r.lines.length>0&&r.lines.length<=100,'Cần từ 1 đến 100 dòng định lượng.');
  const seen=new Set();
  function checkCycle(id) {
    requireValue(id!==materialId,'Công thức bán thành phẩm tạo vòng lặp.');
    if(seen.has(id)) return;
    seen.add(id);
    b.recipes.find(x=>x.active&&x.materialId===id)?.lines.forEach(x=>checkCycle(x.materialId));
  }
  const batchYield=materialId?num(r.batchYield??1,0.000001):1;
  const lossPercent=materialId?num(r.lossPercent??0):0;
  const net=batchYield*(1-lossPercent/100);
  requireValue(net>=0.000001,'Sản lượng sau hao hụt phải lớn hơn 0.');
  const lines=r.lines.map(x=>{
    const id=find(b.materials,x.materialId).id;
    if(materialId) checkCycle(id);
    return {materialId:id,qty:num(num(x.qty,0.000001)/net,0.000001)};
  });
  requireValue(new Set(lines.map(x=>x.materialId)).size===lines.length,'Nguyên liệu bị lặp.');
  const old=b.recipes.find(x=>x.active&&x.productId===productId&&x.materialId===materialId&&x.variant===variant);
  if(old) old.active=false;
  b.recipes.unshift({id:uuid(),productId,materialId,variant,lines,batchYield,lossPercent,targetPercent:old?.targetPercent,version:(old?.version||0)+1,active:true,actor:b.actor,date:new Date().toISOString()});
}
function saveEntry(b,action,r) {
  const rows=action==='material'?b.materials:b.suppliers;
  const row=r.id?find(rows,r.id):{id:uuid()};
  const name=str(r.name);
  requireValue(name&&!rows.some(x=>x!==row&&x.name.toLowerCase()===name.toLowerCase()),'Tên trống hoặc đã tồn tại.');
  row.name=name;
  if(action==='supplier') Object.assign(row,{phone:str(r.phone),address:str(r.address,300)});
  else {
    const unit=str(r.unit,25),buyUnit=str(r.buyUnit||unit,25),factor=num(r.factor??1,0.000001);
    requireValue(unit&&(!row.unit||row.unit===unit)&&(unit!==buyUnit||factor===1),'Đơn vị cơ sở hoặc hệ số quy đổi không hợp lệ.');
    if(r.supplierId) find(b.suppliers,r.supplierId);
    const code=str(r.code)||row.code||'NVL-'+row.id.slice(0,6).toUpperCase();
    requireValue(!rows.some(x=>x!==row&&x.code===code),'Trùng mã nguyên liệu.');
    Object.assign(row,{unit,buyUnit,factor,code,min:num(r.min??0),category:str(r.category),supplierId:r.supplierId||null,
      location:str(r.location),image:str(r.image,2048),lots:row.lots||[],cost:row.cost||0});
  }
  if(!r.id) rows.push(row);
  return row;
}
// Drafting needs no movement history, orders or supplier invoices.
async function recipeCatalog(db,org) {
  const [book,products]=await Promise.all([read(db,org),db.product.findMany({
    where:{organizationId:org},select:{id:true,name:true,price:true,isActive:true},
    orderBy:[{name:'asc'},{id:'asc'}],
  })]);
  return {products,materials:book.materials,suppliers:book.suppliers,recipes:book.recipes.filter(x=>x.active)};
}

async function inventoryWrite(db,user,action,r) {
  requireValue(user.role==='ADMIN'&&user.organizationId,'Cần quyền quản trị.',403);
  if(db.$transaction) return db.$transaction(tx=>inventoryWrite(tx,user,action,r));
  const b=await read(db,user.organizationId,true);
  b.actor=user.name||user.id;
  const helpers={num,str,requireValue,find,round,uuid,move};
  if(action==='adminPlan'){
    try {
      const results=await adminPlan.apply(db,b,r.items,{num,requireValue,recipe});
      await save(db,b);
      return adminPlan.verify(await read(db,b.org),results,requireValue);
    } catch(error) {
      if(error.publicMessage) error.publicMessage+=' Chưa lưu mục nào trong nhóm thay đổi.';
      throw error;
    }
  }
  if(action.startsWith('invoice')){
    await invoices.write(db,b,action,r,helpers);
  } else if(action==='target'){
    const selected=find(b.recipes,r.recipeId);
    const percent=r.percent===null?null:num(r.percent,0.01);
    requireValue(selected.active&&selected.productId&&percent<=100,'Chọn món hiện hành và tỷ lệ từ 0,01 đến 100%.');
    selected.targetPercent=percent;
  } else if(action==='allergens'){
    find(b.materials,r.materialId).allergens=str(r.allergens,300);
  } else if(action==='move'&&r.kind==='COUNT'){
    if(r.sessionId) requireValue(await db.posSession.findFirst({where:{id:str(r.sessionId),organizationId:b.org}}),'Ca không thuộc quán.');
    audit.propose(b,r,user,helpers);
  } else if(action==='reviewCount'){
    audit.review(b,r,user,helpers);
  } else if(action==='material'||action==='supplier') {
    saveEntry(b,action,r);
  } else if(action==='draft'||action==='approve') {
    const product=await db.product.findFirst({where:{id:str(r.productId),organizationId:b.org}});
    requireValue(product && product.name===r.productName,'Món đã thay đổi. Hãy tải lại kho.',409);
    requireValue(!b.recipes.some(x=>x.active&&x.productId===product.id&&!x.variant),'Đã có công thức tiêu chuẩn.',409);
    requireValue(Array.isArray(r.lines)&&r.lines.length>0&&r.lines.length<=100,'Cần từ 1 đến 100 nguyên liệu.');
    const lines=r.lines.map(x=>({name:str(x.name),unit:str(x.unit,25),qty:num(x.qty,0.000001)}));
    const key=x=>x.name.toLowerCase();
    requireValue(lines.every(x=>x.name&&x.unit)&&new Set(lines.map(key)).size===lines.length,'Thiếu tên, đơn vị hoặc nguyên liệu trùng nhau.');
    const previous=b.drafts.find(x=>x.productId===product.id);
    requireValue((previous?.revision||0)===(r.revision??0),'Bản nháp đã thay đổi. Hãy mở lại.',409);
    b.drafts=b.drafts.filter(x=>x.productId!==product.id);
    if(action==='draft') b.drafts.push({productId:product.id,lines,revision:(previous?.revision||0)+1});
    else {
      requireValue(r.confirmed===true,'Cần xác nhận áp dụng công thức.');
      const parts=lines.map(line=>{
        const existing=b.materials.find(m=>key(m)===key(line));
        requireValue(!existing||existing.unit===line.unit,'Đơn vị kho của '+line.name+' là '+existing?.unit+'. Hãy quy đổi lại.');
        const unit=line.unit;
        const bulk=unit==='g'||unit==='ml';
        const m=existing||saveEntry(b,'material',{name:line.name,unit,buyUnit:bulk?(unit==='g'?'kg':'lít'):unit,factor:bulk?1000:1});
        return {materialId:m.id,qty:line.qty};
      });
      recipe(b,{productId:product.id,lines:parts});
    }
  } else if(action==='recipeEdit'){
    // Resolve the pinned version again under the StockBook row lock.
    const current=b.recipes.find(x=>x.active&&x.productId&&x.id===r.recipeId);
    requireValue(current,'Công thức đã đổi. Hãy lập lại bản nháp từ phiên bản mới.',409);
    requireValue(Array.isArray(r.lines)&&r.lines.length>0&&r.lines.length<=current.lines.length,'Thiếu dòng cần sửa.');
    const changes=new Map(r.lines.map(l=>[l.materialId,num(l.qty,0.000001)]));
    requireValue(changes.size===r.lines.length&&[...changes.keys()].every(id=>current.lines.some(l=>l.materialId===id)),'Dòng định lượng không thuộc công thức hoặc bị lặp.');
    const lines=current.lines.map(l=>({...l,qty:changes.get(l.materialId)??l.qty}));
    requireValue(lines.some((l,i)=>l.qty!==current.lines[i].qty),'Định lượng chưa thay đổi.');
    recipe(b,{productId:current.productId,variant:current.variant,lines});
  } else if(action==='recipe'||action==='recipeCreate'){
    if(action==='recipeCreate') requireValue(r.productId&&!b.recipes.some(x=>x.active&&x.productId===r.productId&&x.variant===str(r.variant,50)),
      'Món đã có công thức. Hãy yêu cầu sửa định lượng để giữ các dòng còn lại.',409);
    if(r.productId) requireValue(await db.product.findFirst({where:{id:r.productId,organizationId:b.org}}),'Món không thuộc quán.');
    recipe(b,r);
  } else if(action==='move') move(b,r);
  else {
    requireValue(action==='receipt'&&Array.isArray(r.lines)&&r.lines.length&&r.lines.length<=200,'Phiếu nhập không hợp lệ.');
    r.lines.forEach(line=>move(b,{...line,kind:'IN'}));
  }
  await save(db,b);
  return {ok:true};
}

// Existing product/variant pairs retain the exact recipe saved on the ticket.
// Newly added pairs use the current active recipe.
function plan(b,lines,allocation) {
  const groups=new Map();
  for(const line of lines) {
    const options=b.recipes.filter(r=>r.active&&r.productId===line.productId);
    if(!options.length) continue;
    const variant=/^\[BOM:([^\]]+)\]/.exec(line.note||'')?.[1]||'';
    const pinned=allocation?.items.find(item=>item.productId===line.productId && item.variant===variant);
    const r=pinned ? {id:pinned.recipeId,lines:pinned.lines,productId:pinned.productId}
      : options.find(r=>r.variant===variant);
    requireValue(r,'Chọn đúng phiên bản công thức cho món trước khi gửi.',409);
    const x=groups.get(r.id)||{productId:r.productId,variant,recipeId:r.id,qty:0,gross:0,lines:r.lines};
    x.qty+=num(line.quantity,1);
    x.gross+=Number(line.lineTotal||0);
    groups.set(r.id,x);
  }
  return [...groups.values()];
}
function reserve(b,items) {
  for(const item of items) item.picks=item.lines.flatMap(l=>take(b,find(b.materials,l.materialId),num(l.qty*item.qty,0.000001),'RESERVE','Giữ cho đơn'));
}
function settle(b,items,consume) {
  for(const item of items) {
    item.cost=0;
    for(const pick of item.picks){
      const m=find(b.materials,pick.materialId), lot=find(m.lots,pick.lotId);
      requireValue(lot.reserved>=pick.qty,'Lượng giữ không khớp.',409);
      lot.reserved=round(lot.reserved-pick.qty);
      if(consume){
        requireValue(!lot.expiry||lot.expiry>=b.date,'Lô đã hết hạn. Hãy giải phóng và giữ lại nguyên liệu.',409);
        lot.qty=round(lot.qty-pick.qty);
        pick.cost=m.cost;
        item.cost=round(item.cost+pick.qty*m.cost);
      }
      log(b,m,lot,consume?'SALE':'RELEASE',consume?-pick.qty:pick.qty,'');
    }
  }
}
async function allocation(db,org,id) {
  return store.readStockOrder(db, org, id);
}
function sameItems(previous,items) {
  if(!previous || previous.items.length!==items.length) return false;
  const quantities=new Map(previous.items.map(item=>[item.recipeId,item.qty]));
  return items.every(item=>quantities.get(item.recipeId)===item.qty);
}

async function checkStock(db,org,{lines,orderId}) {
  requireValue(Array.isArray(lines)&&lines.length<=500,'Danh sách món không hợp lệ.');
  // Read reservations and lots from one snapshot even if a ticket changes concurrently.
  if(orderId && db.$transaction) return db.$transaction(
    tx=>checkStock(tx,org,{lines,orderId}), {isolationLevel:'RepeatableRead'}
  );
  const b=await read(db,org);
  const old=await allocation(db,org,orderId);
  const items=plan(b,lines,old);
  if(old?.state==='USED'){
    requireValue(sameItems(old,items),'Đơn đã xuất kho. Hãy tạo đơn bổ sung hoặc hủy để ghi nhận hao hụt.',409);
    return {ok:true};
  }
  if(old?.state==='HELD' && sameItems(old,items)){
    // Simulate consumption (including expiry checks) without saving the book.
    settle(b,old.items,true);
    return {ok:true};
  }
  if(old?.state==='HELD') settle(b,old.items,false);
  reserve(b,items);
  return {ok:true};
}
async function syncOrder(tx,orderId,event,actor) {
  const order=await tx.order.findUniqueOrThrow({where:{id:orderId},include:{lines:{include:{product:true}},kdsTicket:true}});
  const org=order.organizationId;
  const old=await allocation(tx,org,orderId);
  const preBook=await read(tx,org,false,false);
  if(!preBook.recipes.length) return;
  // Existing kitchen tickets sent before BOM activation have no reservation.
  if(!old && order.kdsTicket && event!=='SEND') return;
  const cancel=event==='CANCEL'||event==='RELEASE';
  if(old?.state==='CANCELLED'||(!old&&cancel)) return;
  const preItems=cancel?[]:plan(preBook,order.lines,old);
  const touched=[
    ...(old?.items||[]).flatMap(i=>[...(i.lines||[]),...(i.picks||[])].map(x=>x.materialId)),
    ...preItems.flatMap(i=>(i.lines||[]).map(x=>x.materialId)),
  ];
  await store.lockMaterials(tx,org,touched);
  const b=await read(tx,org,false,false);
  Object.assign(b,{actor,orderId});
  const items=cancel?[]:plan(b,order.lines,old);
  const unchanged=sameItems(old,items);
  let next=old;
  if(cancel){
    if(old.state==='HELD') settle(b,old.items,false);
    if(old.state==='USED') for(const item of old.items) for(const p of item.picks) {
      const m=find(b.materials,p.materialId);
      log(b,m,find(m.lots,p.lotId),'CANCEL',-p.qty,'Hủy sau pha chế, không trừ lần hai',p.cost);
    }
    next={state:'CANCELLED',items:old.items};
  } else {
    if(!unchanged){
      requireValue(old?.state!=='USED','Đơn đã xuất kho. Hãy tạo đơn bổ sung hoặc hủy để ghi nhận hao hụt.',409);
      if(old?.state==='HELD') settle(b,old.items,false);
      if(!old&&!items.length) return;
      reserve(b,items);
      next={state:'HELD',items};
    }
    const preparing=['START','COMPLETE'].includes(event)||['PREPARING','COMPLETED'].includes(order.kdsTicket?.stage);
    const direct=event==='PAY'&&(!order.kdsTicket||!order.lines.some(l=>l.product.showOnKds));
    if(next.state==='HELD'&&(preparing||direct)){
      settle(b,next.items,true);
      next.state='USED';
    }
    if(event==='PAY'){
      next.paidAt=new Date().toISOString();
      for(const item of next.items) {
        const gross=items.find(i=>i.productId===item.productId&&i.variant===item.variant).gross;
        item.revenue=order.subtotal>0?Math.round(gross*(1-Number(order.discountAmount)/Number(order.subtotal))):0;
      }
    }
  }
  await store.saveStockOrder(tx,b.org,orderId,next);
  await save(tx,b);
}
function recipeDetails(b,r){
  const lines=r.lines.map(l=>{
    const m=find(b.materials,l.materialId);
    return {...l,name:m.name,unit:m.unit,cost:m.cost,remaining:Math.floor(round(available(m,b.date)/l.qty))};
  });
  return {...r,lines,cost:sum(lines,l=>l.cost*l.qty),available:Math.min(...lines.map(l=>l.remaining))};
}
async function availability(db,org) {
  const b=await read(db,org);
  return b.recipes.filter(r=>r.active&&r.productId).map(r=>{
    const {productId,variant,available,lines}=recipeDetails(b,r);
    return {productId,variant,available,lines:lines.map(({name,unit,qty})=>({name,unit,qty}))};
  });
}
async function inventoryReport(db,org,{estimates=false}={}) {
  const [b,products,logs,orders,sessions]=await Promise.all([
    read(db,org),db.product.findMany({where:{organizationId:org},select:{id:true,name:true,price:true,isActive:true},orderBy:{name:'asc'}}),
    db.stockMovement.findMany({where:{organizationId:org,date:{gte:new Date(Date.now()-90*86400000)}},orderBy:[{date:'desc'},{id:'desc'}]}),
    db.stockOrder.findMany({where:{organizationId:org,state:'USED',paidAt:{gte:new Date(Date.now()-30*86400000)}},include:{items:{include:{recipeLines:true,picks:true}}}}),
    db.posSession.findMany({where:{organizationId:org},select:{id:true,openedAt:true,closedAt:true},orderBy:{openedAt:'desc'},take:100})
  ]);
  const history=logs.map(store.mapMovement);
  const since=new Date(Date.now()-30*86400000).toISOString();
  const movements=history.filter(x=>x.date>=since);
  const threshold=new Date(Date.now()-14*86400000).toISOString();
  const materials=b.materials.map(m=>{
    const stock=sum(m.lots,l=>l.qty), reserved=sum(m.lots,l=>l.reserved);
    const free=available(m,b.date);
    const dailyUse=sum(movements.filter(x=>x.materialId===m.id&&x.date>=threshold&&['OUT','SALE','CONSUME'].includes(x.kind)),x=>-x.qty)/14;
    return {...m,stock,reserved,available:free,value:stock*m.cost,dailyUse:round(dailyUse),
      daysLeft:dailyUse?Math.floor(free/dailyUse):null,suggested:Math.max(0,round(7*dailyUse+m.min-free))};
  });
  const sales=new Map();
  for(const orderRow of orders) for(const x of store.mapStockOrder(orderRow).items){
    const key=x.productId+':'+x.variant;
    const row=sales.get(key)||{productId:x.productId,variant:x.variant,qty:0,revenue:0,cost:0};
    for(const field of ['qty','revenue','cost']) row[field]+=x[field];
    sales.set(key,row);
  }
  const total=kinds=>sum(movements.filter(m=>kinds.includes(m.kind)),m=>Math.abs(m.qty)*m.cost);
  const data={materials,drafts:b.drafts,products:products.map(p=>({...p,price:Number(p.price)})),suppliers:b.suppliers,
    recipes:b.recipes.map(r=>recipeDetails(b,r)),movements,sales:[...sales.values()],forecastDays:7,
    summary:{value:sum(materials,m=>m.value),received:total(['IN']),issued:total(['OUT','SALE','CONSUME','WASTE']),waste:round(total(['WASTE','CANCEL'])+sum(movements.filter(m=>m.kind==='COUNT'&&m.qty<0),m=>-m.qty*m.cost))}};
  data.audit=audit.audit(materials,movements,b.reviews,sessions);
  data.outlook=audit.forecast(materials,history,b.suppliers);
  data.invoicing=await invoices.report(db,b);
  data.costing=costs.report({...data,movements:history});
  data.bom4=require('./bom4').report(data);
  data.bom5=require('./bom5').report(data);
  if(estimates){
    const report=await require('./warehouseReport').report(db,org,{},data);
    data.warehouse=report;
    // Estimates are for planning only. Do not append to the movement ledger or audit.
    const projected=report.estimates.map(x=>({...x,qty:-x.qty,kind:'SALE',date:x.date+'T12:00:00+07:00'}));
    if(projected.length){
      data.outlook=audit.forecast(materials,history.concat(projected),b.suppliers);
      const cutoff=Date.now()-14*86400000;
      for(const m of materials){
        const extra=projected.filter(x=>x.materialId===m.id&&Date.parse(x.date)>=cutoff);
        if(!extra.length)continue;
        m.dailyUse=round(m.dailyUse+sum(extra,x=>-x.qty)/14);
        m.daysLeft=m.dailyUse?Math.floor(m.available/m.dailyUse):null;
        m.suggested=Math.max(0,round(7*m.dailyUse+m.min-m.available));
      }
    }
  }
  return data;
}
module.exports={inventoryWrite,inventoryReport,availability,checkStock,syncOrder,recipeCatalog};
