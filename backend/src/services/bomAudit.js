const { randomUUID } = require('node:crypto');
const round = x => Math.round(x*1e6)/1e6;
const day = 86400000;
const viDate = ms => new Date(ms+7*3600000).toISOString().slice(0,10);
const usage = new Set(['SALE','CONSUME','OUT']);
const physical = new Set(['IN','MAKE','SALE','CONSUME','OUT','WASTE','COUNT']);

function quantity(m,lotId) {
  return round(m.lots.reduce((total,l)=>total+(!lotId||l.id===lotId?l.qty:0),0));
}
function propose(book,r,user,{find,num,str,requireValue}) {
  const m=find(book.materials,r.materialId);
  const lot=r.lotId?find(m.lots,r.lotId):null;
  const expected=quantity(m,lot?.id), actual=num(r.qty);
  const held=lot?lot.reserved:round(m.lots.reduce((v,l)=>v+l.reserved,0));
  requireValue(actual>=held,'Số kiểm đếm thấp hơn lượng đang giữ cho đơn.',409);
  requireValue(!book.reviews.some(x=>x.materialId===m.id&&x.status==='pending'),'Còn phiếu chờ duyệt cho nguyên liệu này.',409);
  const delta=round(actual-expected);
  book.reviews.unshift({id:randomUUID(),materialId:m.id,name:m.name,unit:m.unit,
    lotId:lot?.id,lot:lot?.code,expected,actual,delta,lossValue:Math.round(Math.max(0,-delta)*m.cost),
    reason:str(r.reason,300),actor:book.actor,userId:user.id,date:new Date().toISOString(),
    sessionId:r.sessionId||null,status:'pending'});
}

function review(book,r,user,{find,str,requireValue,move}) {
  const row=find(book.reviews,r.id);
  requireValue(row.status==='pending','Phiếu đã được xử lý.',409);
  const note=str(r.note,250);
  requireValue(note&&['approve','reject'].includes(r.decision),'Chọn quyết định và ghi giải trình.');
  const m=find(book.materials,row.materialId);
  if(r.decision==='approve'){
    requireValue(quantity(m,row.lotId)===row.expected,'Tồn đã thay đổi. Hãy từ chối phiếu và kiểm đếm lại.',409);
    move(book,{materialId:m.id,kind:'COUNT',lotId:row.lotId,qty:row.actual,reason:note});
    for(const item of book.log) Object.assign(item,{reviewId:row.id,sessionId:row.sessionId});
    row.lossValue=Math.round(Math.max(0,-row.delta)*m.cost);
  }
  Object.assign(row,{note,status:r.decision==='approve'?'approved':'rejected',
    reviewer:book.actor,reviewerId:user.id,reviewedAt:new Date().toISOString()});
}

// Reconstruct book opening by reversing only physical movements. CANCEL is
// informational because SALE already deducted the stock, even on a void.
function audit(materials,movements,reviews,sessions) {
  const rows=materials.map(m=>{
    let net=0,incoming=0,used=0,waste=0,delta=0,lossValue=0,shortage=0,counts=0,out=0;
    for(const x of movements){
      if(x.materialId!==m.id||!physical.has(x.kind)) continue;
      net+=x.qty;
      if(x.kind==='IN'||x.kind==='MAKE') incoming+=x.qty;
      if(x.kind==='SALE'||x.kind==='CONSUME') used-=x.qty;
      if(x.kind==='OUT') out-=x.qty;
      if(x.kind==='WASTE') waste-=x.qty;
      if(x.kind==='COUNT'){
        counts++; delta+=x.qty;
        shortage+=Math.max(0,-x.qty);
        lossValue+=Math.max(0,-x.qty)*x.cost;
      }
    }
    const opening=round(m.stock-net);
    const base=opening+incoming;
    return {materialId:m.id,name:m.name,unit:m.unit,opening,incoming:round(incoming),used:round(used),
      waste:round(waste),out:round(out),closing:m.stock,delta:round(delta),counted:counts>0,
      expected:round(m.stock-delta),actualUsage:counts?round(used-delta):null,
      lossValue:Math.round(lossValue),lossPercent:counts&&base>0?round(100*shortage/base):null};
  });
  return {rows,reviews,sessions};
}

function forecast(materials,movements,suppliers,now=Date.now()){
  const midnight=Date.parse(viDate(now)+'T00:00:00+07:00');
  const byMaterial=new Map();
  for(const x of movements){
    if(!usage.has(x.kind)&&x.kind!=='IN') continue;
    if(!byMaterial.has(x.materialId)) byMaterial.set(x.materialId,{prices:new Map(),days:new Map()});
    const {days,prices}=byMaterial.get(x.materialId);
    const time=Date.parse(x.date);
    if(x.kind==='IN'){
      if(x.supplierId && x.cost>0 && (!prices.has(x.supplierId)||time>prices.get(x.supplierId).time))
        prices.set(x.supplierId,{cost:x.cost,time});
    } else if(time>=midnight-28*day && time<midnight) {
      const key=viDate(time);
      days.set(key,(days.get(key)||0)-x.qty);
    }
  }
  return materials.map(m=>{
    const {prices,days}=byMaterial.get(m.id)||{prices:new Map(),days:new Map()};
    const week=Array.from({length:7},(_,i)=>{
      const time=midnight+i*day;
      let total=0;
      for(let j=1;j<=4;j++) total+=days.get(viDate(time-7*j*day))||0;
      return {date:viDate(time),qty:round(total/4)};
    });
    const demand=round(week.reduce((n,d)=>n+d.qty,0));
    const offers=suppliers.filter(s=>prices.has(s.id)).sort((a,b)=>prices.get(a.id).cost-prices.get(b.id).cost);
    const vendor=offers[0]||suppliers.find(s=>s.id===m.supplierId);
    return {materialId:m.id,name:m.name,unit:m.unit,available:m.available,week,demand,
      observedDays:days.size,suggested:Math.max(0,round(demand+m.min-m.available)),
      supplier:vendor?.name,supplierId:vendor?.id,unitCost:prices.get(vendor?.id)?.cost??m.cost};
  });
}
module.exports={audit,forecast,propose,review};

