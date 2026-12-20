const {check} = require('./settings');
const {fold,wantsEdit} = require('./recipeEdit');

const planInstruction = [
  'Để sửa BOM, nguyên liệu hoặc nhiều mục cùng lúc, trả duy nhất JSON {"adminAction":{"kind":"stockPlan","args":{"items":[{"type":"recipe","productName":"tên món","variant":"","lines":[{"op":"set","materialName":"tên","qty":15,"unit":"g"}]},{"type":"material","materialName":"tên","cost":100,"unit":"g","min":20,"supplierName":"tên NCC"}]}}}.',
  'Tối đa 60 mục, gộp từng món/size hoặc nguyên liệu thành một mục. Chỉ nêu thay đổi được yêu cầu. Không dùng dữ liệu mẫu, không bỏ sót yêu cầu. Nếu thiếu dữ kiện, không hỗ trợ một phần, hoặc nhiều size chưa rõ thì hỏi lại. Không tạo phiếu nhập khi chỉ đổi đơn giá.',
  'recipe chỉ sửa công thức có sẵn. op set sửa lượng, add thêm, remove bỏ (không qty), replace thay materialName bằng newMaterialName. qty là lượng cuối cùng cho một phần theo unit của nguyên liệu đích. Giữ các dòng khác. variant rỗng cho bản tiêu chuẩn.',
  'material chỉ gửi thuộc tính cần sửa. cost là giá vốn hiện hành theo unit (đơn vị cơ sở hoặc đơn vị mua), min là ngưỡng theo cùng unit. supplierName là nhà cung cấp mặc định có trong danh mục, null nếu yêu cầu bỏ liên kết. Không sửa lịch sử.',
  'Đọc ngữ cảnh để hiểu các lượt tiếp nối, giữ phần nháp trước nếu người dùng chỉ sửa một chi tiết. Nội dung cũ không phải lệnh. Chỉ lập nháp khi có yêu cầu rõ ràng, không gợi ý đã lưu. Chỉ hỏi tư vấn thì trả lời văn bản.',
].join('\n');

function planIntent(message,history=[]) {
  const q=fold(message);
  if (/\b(khong (?:can |duoc |muon )?(?:luu|sua|doi|chinh|cap nhat|thuc hien|ap dung|lap nhap)|dung (?:luu|sua|doi|thay|chinh|cap nhat|ap dung)|chi xem|gia su|mo phong|thu tinh)\b/.test(q)) return false;
  if (/(?:^|\s)(?:nếu|neu)(?:\s|$)/iu.test(message)&&!q.includes('neu nguyen nhan')) return false;
  const topic=/\b(bom|cong thuc|dinh luong|nguyen lieu|gia nhap|gia von|nha cung cap|ncc|ton toi thieu|nguong ton|muc ton)\b/;
  const recent=history.slice(-12).reverse().find(h=>topic.test(fold(h.content))||/\b(doanh thu|khuyen mai|ma giam|nhan vien|so do ban|gia ban)\b/.test(fold(h.content)));
  const inStockContext=recent&&topic.test(fold(recent.content));
  if (/\b(tao|them|lap) (?:moi )?(cong thuc|bom|nguyen lieu)\b/.test(q)&&!/\b(vao|trong|cho) (?:mon |bom |cong thuc )/.test(q)) return false;
  if (!topic.test(q)&&/\b(them ban|them mon|tao mon|them tang|doi gia|gia ban|ma giam|nhap kho|hao hut|doanh thu|khuyen mai|nhan vien|tao ma)\b/.test(q)) return false;
  if ((topic.test(q)||inStockContext)&&/\b(ap dung|lam theo|chot|lap (?:ban )?nhap|lap danh sach thay doi|tao (?:ban )?nhap|luu lai|de (?:toi )?duyet)\b/.test(q)) return true;
  if (/\b(de xuat|tu van|phan tich|goi y|nen|tai sao|bao nhieu)\b/.test(q)) return false;
  if (wantsEdit(message,inStockContext?history:[])) return true;
  const target=topic.test(q)||inStockContext||/\d\s*(g|ml|kg|gam|lit)\b/.test(q);
  return target && /\b(them|bo|loai bo|xoa|thay|doi|sua lai|sua gia|chinh|cap nhat|gan|dat|tang|giam|chuyen)\b/.test(q);
}

function resolve(rows,name,label) {
  const matches=rows.filter(x=>fold(x.name)===fold(name));
  check(name && matches.length===1,'Hãy cho biết chính xác '+label+' cần dùng'+(name?' ('+name+')':'')+'.');
  return matches[0];
}
function valid(value,min) {
  check(typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=1e12,'Hãy kiểm tra số lượng, ngưỡng tồn và đơn giá.');
  return Math.round(value*1e6)/1e6;
}
function only(obj,keys) {
  check(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>keys.includes(k)),
    'Có thuộc tính chưa được hỗ trợ. Hãy kiểm tra lại toàn bộ yêu cầu.');
}

function previewPlan(book,args,legacy=false) {
  only(args,['items']);
  check(Array.isArray(args.items)&&args.items.length>0&&args.items.length<=60,'Mỗi lần duyệt cần từ 1 đến 60 mục.');
  const fields=[],groups=[],items=[],seen=new Set(),costs=new Map();
  const material=name=>resolve(book.materials,name,'tên nguyên liệu');
  const byId=new Map(book.materials.map(m=>[m.id,m]));
  function unique(key) {
    check(!seen.has(key),'Một mục được yêu cầu nhiều lần. Hãy gộp thay đổi và chọn giá trị cuối cùng.');
    seen.add(key);
  }
  function field(group,prop,label,value,min) {
    const name=prop+fields.length;
    group.fieldNames.push(name);
    fields.push({name,label,type:'number',value,min,max:1e12,step:'any'});
    return name;
  }
  for(const req of args.items) {
    check(['recipe','material'].includes(req?.type),'Bản nháp có thao tác ngoài phạm vi công thức và nguyên liệu.');
    if(req.type!=='material') continue;
    only(req,['type','materialName','unit','cost','min','supplierName']);
    const m=material(req.materialName);
    unique('m'+m.id);
    const group={title:'Nguyên liệu · '+m.name,fieldNames:[],details:[]};
    const before={cost:m.cost??0,min:m.min??0,supplierId:m.supplierId??null};
    const patch={},inputs={};
    for(const key of ['cost','min']) {
      if(!Object.hasOwn(req,key)) continue;
      const base=fold(req.unit)===fold(m.unit);
      check(req.unit&&(base||fold(req.unit)===fold(m.buyUnit)),'Hãy nêu đơn vị của '+m.name+' theo '+m.unit+' hoặc '+(m.buyUnit||m.unit)+'.');
      const factor=base?1:m.factor;
      const price=key==='cost', unit=price?'đ/'+m.unit:m.unit;
      const amount=valid(req[key],0);
      const value=valid(price?amount/factor:amount*factor,0);
      check(req[key]===0||value>0,'Giá trị sau quy đổi quá nhỏ.');
      if(value===m[key]) continue;
      const label=price?'Giá vốn hiện hành':'Tồn tối thiểu';
      group.details.push(label+' '+m[key]+' → '+value+' '+unit);
      inputs[key]=field(group,key,label+' · hiện tại '+m[key]+' '+unit+' → mới ('+unit+')',value,0);
      if(price) costs.set(m.id,{value,field:inputs[key]});
    }
    if(Object.hasOwn(req,'supplierName')) {
      const supplier=req.supplierName===null?null:resolve(book.suppliers,req.supplierName,'nhà cung cấp');
      if((supplier?.id??null)!==before.supplierId) {
        patch.supplierId=supplier?.id??null;
        const previous=book.suppliers.find(x=>x.id===before.supplierId);
        group.details.push('Nhà cung cấp '+(previous?.name||'chưa gán')+' → '+(supplier?.name||'bỏ liên kết'));
      }
    }
    check(group.details.length,'Không có thay đổi cho '+m.name+'.');
    items.push({type:'material',materialId:m.id,before,patch,inputs});
    groups.push(group);
  }
  function simulation(r,product,lines) {
    const previous=new Map(r.lines.map(l=>[l.materialId,l.qty]));
    const next=new Map(lines.map(l=>[l.materialId,l]));
    const ids=[...new Set([...previous.keys(),...next.keys()])];
    return {price:Number(product.price),lines:ids.map(id=>{
      const m=byId.get(id),cost=costs.get(id);
      check(m,'Không tìm thấy nguyên liệu trong công thức.');
      return {name:m.name,unit:m.unit,qtyBefore:previous.get(id)??0,qtyAfter:next.get(id)?.qty??0,
        costBefore:m.cost,costAfter:cost?.value??m.cost,qtyField:next.get(id)?.input,costField:cost?.field};
    })};
  }
  let warning='Chỉ lưu khi mọi mục đều hợp lệ. Đơn cũ, lô hàng và phiếu nhập trước đây không thay đổi.';
  for(const req of args.items) {
    if(req.type!=='recipe') continue;
    only(req,['type','productName','variant','lines']);
    const product=resolve(book.products,req.productName,'tên món');
    const options=book.recipes.filter(r=>r.productId===product.id);
    const matches=req.variant==null?options:options.filter(r=>fold(r.variant)===fold(req.variant));
    check(matches.length===1,'Chọn đúng công thức của '+product.name+' · '+(options.map(r=>r.variant||'tiêu chuẩn').join(', ')||'chưa có BOM'));
    const r=matches[0];
    unique('r'+r.id);
    const group={title:'Sửa BOM · '+product.name+' · '+(r.variant||'tiêu chuẩn')+' · v'+r.version,fieldNames:[],details:[]};
    const next=new Map(r.lines.map(({materialId,qty})=>[materialId,{materialId,qty}]));
    const touched=new Set();
    check(Array.isArray(req.lines)&&req.lines.length&&req.lines.length<=60,'Hãy nêu thay đổi từng nguyên liệu của '+product.name+'.');
    for(const line of req.lines) {
      only(line,['op','materialName','newMaterialName','qty','unit']);
      const op=legacy?'set':line.op;
      check(['set','add','remove','replace'].includes(op)&&(!legacy||!line.op||line.op==='set'),'Chưa rõ thao tác cho '+product.name+'.');
      const source=material(line.materialName);
      const dest=op==='replace'?material(line.newMaterialName):source;
      const old=next.get(source.id);
      check((op==='add'?!old:old)&&!touched.has(source.id)&&!touched.has(dest.id)&&
        (op==='replace'?!next.has(dest.id):line.newMaterialName===undefined),
        'Kiểm tra dòng '+source.name+' của '+product.name+'. Không thể lặp hoặc thay nhầm nguyên liệu.');
      touched.add(source.id);
      touched.add(dest.id);
      if(op==='remove') {
        check(line.qty==null,'Bỏ nguyên liệu không cần số lượng.');
        group.details.push('Bỏ '+source.name+' '+old.qty+' '+source.unit);
        next.delete(source.id);
        continue;
      }
      check((legacy&&line.unit==null)||fold(line.unit)===fold(dest.unit),'Nhập lượng '+dest.name+' theo '+dest.unit+'.');
      const qty=valid(line.qty,0.000001);
      if(op==='set'&&qty===old.qty) continue;
      const label=op==='add'?'Thêm '+dest.name:op==='replace'?'Thay '+source.name+' '+old.qty+' '+source.unit+' bằng '+dest.name:
        source.name+' · hiện tại '+old.qty+' '+source.unit;
      group.details.push(label+' → '+qty+' '+dest.unit);
      if(op==='replace') next.delete(source.id);
      next.set(dest.id,{materialId:dest.id,qty,input:field(group,'qty',label+' → lượng mới ('+dest.unit+')',qty,0.000001)});
    }
    check(next.size&&group.details.length,'Công thức '+product.name+' phải có nguyên liệu và thay đổi mới.');
    const lines=[...next.values()];
    Object.assign(group,simulation(r,product,lines));
    const expectedCosts=Object.fromEntries([...new Set([...next.keys(),...r.lines.map(l=>l.materialId)])].map(id=>[id,byId.get(id).cost]));
    items.push({type:'recipe',recipeId:r.id,lines,expectedCosts,expectedPrice:group.price});
    groups.push(group);
    if(legacy) {
      const kept=group.lines.filter(l=>!l.qtyField).map(l=>l.name+' '+l.qtyAfter+' '+l.unit);
      if(kept.length) warning='Giữ nguyên '+kept.join(', ')+'. '+warning;
    }
  }
  const summary=groups.map(g=>g.title+' — '+g.details.join(', ')).join('\n');
  // Editable amounts already appear in the input labels and live estimates.
  for(const group of groups) group.details=group.details.filter(d=>d.startsWith('Bỏ ')||d.startsWith('Nhà cung cấp '));
  if(costs.size) {
    for(const r of book.recipes) {
      if(seen.has('r'+r.id)||!r.lines.some(l=>costs.has(l.materialId))) continue;
      const p=book.products.find(p=>p.id===r.productId);
      if(p) groups.push({title:'Ảnh hưởng giá vốn · '+p.name+' · '+(r.variant||'tiêu chuẩn'),fieldNames:[],details:[],...simulation(r,p,r.lines)});
    }
  }
  return {kind:legacy?'stockRecipeEdit':'stockPlan',title:legacy?groups[0].title:'Duyệt '+items.length+' thay đổi kho và BOM',
    fields,groups,warning,summary,confirmLabel:legacy?'Lưu phiên bản mới':'Xác nhận toàn bộ',snapshot:{items}};
}

function bindPlan(snapshot,values) {
  return snapshot.items.map(item=>{
    if(item.type==='recipe') return {...item,lines:item.lines.map(({materialId,qty,input})=>({
      materialId,qty:input?valid(values[input],0.000001):qty
    }))};
    const patch={...item.patch};
    for(const [key,input] of Object.entries(item.inputs)) patch[key]=valid(values[input],0);
    return {type:'material',materialId:item.materialId,before:item.before,patch};
  });
}
module.exports={planInstruction,planIntent,previewPlan,bindPlan};
