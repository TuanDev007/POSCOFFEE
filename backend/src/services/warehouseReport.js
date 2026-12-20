const day=86400000;
const dateKey=time=>new Date(+time+7*3600000).toISOString().slice(0,10);
const midnight=date=>Date.parse(date+'T00:00:00+07:00');
function valid(ok){
  const publicMessage='Chọn kỳ báo cáo hợp lệ, tối đa 366 ngày.';
  if(!ok)throw Object.assign(new Error(publicMessage),{status:400,publicMessage});
}
function range({preset='30d',from,to},now=Date.now()){
  const today=midnight(dateKey(now));
  let start=today,end=today+day;
  const month=midnight(dateKey(today).slice(0,7)+'-01');
  switch(preset){
    case 'today':break;
    case 'yesterday':start-=day;end-=day;break;
    case '7d':start-=6*day;break;
    case '30d':start-=29*day;break;
    case 'thisMonth':start=month;break;
    case 'lastMonth':start=midnight(dateKey(month-day).slice(0,7)+'-01');end=month;break;
    case 'custom':
      for(const d of [from,to])valid(typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(midnight(d))&&dateKey(midnight(d))===d);
      start=midnight(from);end=midnight(to)+day;break;
    default:valid(false);
  }
  valid(end>start&&end-start<=366*day);
  const prior=preset==='lastMonth'?midnight(dateKey(start-day).slice(0,7)+'-01'):start-(end-start);
  return {prior,start,end};
}
const key=(id,variant='')=>JSON.stringify([id,variant||'']);
function summarize(data,orders,stockOrders,moves,start,end){
  const period={from:dateKey(start),to:dateKey(end-day)};
  const days=new Map();
  const totals={received:0,issued:0,waste:0,revenue:0,actualCost:0,estimatedCost:0};
  for(let t=start;t<end;t+=day)days.set(dateKey(t),{date:dateKey(t),...totals});
  const summary={...totals,paidOrders:0,actualOrders:0,estimatedOrders:0,missingOrders:0,mixedOrders:0,fallbackDates:0};
  const materials=new Map(data.materials.map(m=>[m.id,m]));
  const recipes=new Map(data.bom4.dishes.map(d=>[key(d.productId,d.variant),d]));
  const names=new Map(data.products.map(p=>[p.id,p.name]));
  const usage=new Map(),prices=new Map(),estimates=[],rows=new Map(),tickets=[];
  const add=(d,k,v)=>{d[k]+=v;summary[k]+=v};
  for(const m of moves){
    const d=days.get(dateKey(m.date));
    if(!d)continue;
    const mat=materials.get(m.materialId);
    const info={name:mat?.name||'Nguyên liệu cũ',unit:mat?.unit||''};
    const qty=Math.abs(Number(m.qty)),value=qty*Number(m.cost);
    if(m.kind==='IN'){
      add(d,'received',value);
      if(!prices.has(m.materialId))prices.set(m.materialId,{...info,points:[]});
      prices.get(m.materialId).points.push({date:d.date,cost:Number(m.cost)});
    }
    if(['OUT','SALE','CONSUME','WASTE'].includes(m.kind))add(d,'issued',value);
    if(['CANCEL','WASTE'].includes(m.kind)||m.kind==='COUNT'&&m.qty<0)add(d,'waste',value);
    if(['OUT','SALE','CONSUME'].includes(m.kind)){
      const u=usage.get(m.materialId)||{...info,quantity:0,value:0};
      u.quantity+=qty;u.value+=value;usage.set(m.materialId,u);
    }
  }
  for(const o of orders){
    const settled=o.payments[0]?.createdAt;
    const d=days.get(dateKey(settled||o.updatedAt));
    if(!d)continue;
    if(!settled)summary.fallbackDates++;
    summary.paidOrders++;
    const actual=new Map((stockOrders.get(o.id)||[]).map(i=>[key(i.productId,i.variant),i]));
    const groups=new Map();
    for(const l of o.lines){
      const variant=/^\[BOM:([^\]]+)\]/.exec(l.note||'')?.[1]||'';
      const id=key(l.productId,variant);
      const g=groups.get(id)||{productId:l.productId,variant,qty:0,weight:0};
      g.qty+=l.quantity;g.weight+=Number(l.lineTotal);groups.set(id,g);
    }
    const revenue=Math.round(Number(o.total)-Number(o.taxAmount));
    add(d,'revenue',revenue);
    const total=[...groups.values()].reduce((s,g)=>s+g.weight,0);
    let quantity=0,cost=0,weight=0,allocated=0;
    const modes=new Set();
    for(const [id,g] of groups){
      const a=actual.get(id),recipe=recipes.get(id);
      const mode=a&&a.qty===g.qty&&Number.isFinite(a.cost)?'actual':recipe?.cost>0?'estimated':'missing';
      modes.add(mode);quantity+=g.qty;
      weight+=g.weight;
      const cumulative=total?Math.round(revenue*weight/total):revenue;
      const amount=cumulative-allocated;allocated=cumulative;
      const k=mode+id;
      const row=rows.get(k)||{productId:g.productId,name:[names.get(g.productId)||'Món cũ',g.variant].filter(Boolean).join(' · '),mode,quantity:0,revenue:0,cost:mode==='missing'?null:0,packaging:0,loss:0,overhead:0};
      row.quantity+=g.qty;row.revenue+=amount;rows.set(k,row);
      if(mode==='missing')continue;
      const c=mode==='actual'?a.cost:recipe.cost*g.qty;
      cost+=c;row.cost+=c;add(d,mode+'Cost',c);
      row.packaging+=(recipe?.packaging??0)*g.qty;
      row.loss+=c/(1-(recipe?.lossPercent??0)/100)-c;
      row.overhead+=data.bom4.overhead*g.qty;
      if(mode==='estimated')for(const l of recipe.lines)estimates.push({date:d.date,materialId:l.materialId,qty:g.qty*l.qty});
    }
    const mode=!modes.size||modes.has('missing')?'missing':modes.size>1?'mixed':[...modes][0];
    summary[mode+'Orders']++;
    tickets.push({number:o.orderNumber,date:d.date,mode,quantity,revenue,cost:mode==='missing'?null:cost});
  }
  const products=[...rows.values()].map(r=>{
    const gross=r.cost==null?null:r.revenue-r.cost;
    return {...r,gross,ratio:r.revenue&&r.cost!=null?100*r.cost/r.revenue:null,
      profit:gross==null?null:gross-r.packaging-r.loss-r.overhead};
  }).sort((a,b)=>b.revenue-a.revenue);
  return {period,summary,products,orders:tickets,estimates,daily:[...days.values()],
    topUsage:[...usage.values()].sort((a,b)=>b.value-a.value).slice(0,10),priceTrends:[...prices.values()]};
}
async function report(db,organizationId,query,data){
  const {prior,start,end}=range(query);
  const dates={gte:new Date(prior),lt:new Date(end)};
  const [orders,moves]=await Promise.all([
    db.order.findMany({where:{organizationId,status:'PAID',OR:[{payments:{some:{createdAt:dates}}},{payments:{none:{}},updatedAt:dates}]},
      select:{id:true,orderNumber:true,total:true,taxAmount:true,updatedAt:true,
        payments:{select:{createdAt:true},orderBy:{createdAt:'desc'},take:1},
        lines:{select:{productId:true,quantity:true,lineTotal:true,note:true}}},
      orderBy:{updatedAt:'desc'}}),
    db.stockMovement.findMany({where:{organizationId,date:dates},select:{date:true,kind:true,qty:true,cost:true,materialId:true},orderBy:{date:'asc'}})
  ]);
  const used=await db.stockOrder.findMany({where:{organizationId,state:'USED',orderId:{in:orders.map(o=>o.id)}},
    select:{orderId:true,data:true,items:{select:{productId:true,variant:true,qty:true,cost:true}}}});
  const actual=new Map(used.map(o=>[o.orderId,(o.items.length?o.items:o.data?.items||[]).map(i=>({...i,cost:i.cost==null?null:Number(i.cost)}))]));
  const current=summarize(data,orders,actual,moves,start,end);
  const previous=summarize(data,orders,actual,moves,prior,start);
  const {period,summary}=previous;
  const categories=new Map();
  for(const m of data.materials){
    const group=m.category||'Chưa phân nhóm';
    categories.set(group,(categories.get(group)||0)+m.value);
  }
  const s=current.summary;
  const estimated=new Map();
  const byId=new Map(data.materials.map(m=>[m.id,m]));
  for(const line of current.estimates){
    const m=byId.get(line.materialId);
    if(!m)continue;
    const row=estimated.get(m.id)||{name:m.name,unit:m.unit,quantity:0,value:0};
    row.quantity+=line.qty;
    row.value+=line.qty*m.cost;
    estimated.set(m.id,row);
  }
  current.estimatedUsage=[...estimated.values()].sort((a,b)=>b.value-a.value);
  for(const part of [current,previous]){
    const t=part.summary;
    t.gross=t.missingOrders?null:t.revenue-t.actualCost-t.estimatedCost;
    t.profit=t.missingOrders?null:part.products.reduce((sum,p)=>sum+p.profit,0);
  }
  Object.assign(s,{stockValue:data.summary.value,materials:data.materials.length,recipes:data.bom4.dishes.length});
  const topStock=data.materials.map(m=>({name:m.name,unit:m.unit,quantity:m.stock,value:m.value})).sort((a,b)=>b.value-a.value).slice(0,10);
  const insights=['Giá vốn ước tính dùng công thức và đơn giá hiện hành. Không ghi xuất kho. Lãi dự kiến trừ bao bì mang đi, hao hụt và vận hành phân bổ, chưa trừ phí nền tảng và thanh toán.'];
  if(s.fallbackDates)insights.push(s.fallbackDates+' đơn thiếu thời điểm thanh toán, dùng ngày cập nhật đơn.');
  if(s.missingOrders)insights.push(s.missingOrders+' đơn thiếu giá vốn. Không tính phần thiếu là lãi.');
  if(topStock.length)insights.push(topStock[0].name+' chiếm giá trị tồn cao nhất hiện tại.');
  const best=[...current.products].sort((a,b)=>b.quantity-a.quantity)[0];
  const ranked=current.products.filter(p=>p.profit!=null).sort((a,b)=>b.profit-a.profit);
  if(best)insights.push('Bán nhiều nhất trong kỳ · '+best.name+' ('+best.quantity+' phần).');
  if(ranked.length)insights.push('Lãi dự kiến cao nhất theo nhóm giá vốn · '+ranked[0].name+'.');
  const losses=ranked.filter(p=>p.profit<0);
  if(losses.length)insights.push('Nguy cơ lỗ theo chi phí mô phỏng · '+losses.map(p=>p.name).join(', ')+'.');
  return {...current,previous:{period,summary},categories:[...categories].map(([name,value])=>({name,value})),topStock,insights};
}
module.exports={range,summarize,report};
