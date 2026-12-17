const { formatVND } = require('../utils/currency');
const { normalized } = require('./reports');
const { check } = require('./settings');
const { normalizeConditions, validateComboProducts, validateCouponValue } = require('../utils/couponConditions');

const nameKey = value => normalized(value).replace(/\s+/g,' ').trim();
const codeKey = value => typeof value === 'string' ? value.trim().toUpperCase() : '';
const numeric = (amount, unit) => Number(amount.replace(/[.,]/g,'')) * (/^(k|nghin|ngan)$/i.test(unit || '') ? 1000 : 1);
const maxAmount = 99_999_999_999;
const types = [{value:'PERCENTAGE',label:'Phần trăm (%)'}, {value:'FIXED',label:'Số tiền (₫)'}];
const states = [{value:'true',label:'Bật'}, {value:'false',label:'Tắt'}];
const select = (name,label,value,options) => ({name,label,type:'select',value,options});
const amount = (name,label,value,max=maxAmount) => ({name,label,type:'number',value:value ?? '',min:0.01,max});
const trimEntity = text => text.trim().replace(/^["“']|["”']$/g,'');

function parse(message) {
  const source = message.normalize('NFC').trim().replace(/[!.]+$/,'');
  const q = normalized(source);
  if (/[?;\n]/.test(q)) return null;
  const prefix = q.match(/^(?:(?:ban oi[ ,]*|vui long |hay |nho ban |ban )+)?/)?.[0].length || 0;
  const command = q.slice(prefix);
  const change = command.match(/^(?:doi|sua|cap nhat|chinh) gia(?: ban)? (?:mon |san pham )?(.+?) (?:thanh |sang |len |xuong |con |la |ve )?(\d{1,3}(?:[.,]\d{3})+|\d+)\s*(k|nghin|ngan|vnd|dong|d|₫)?(?: nhe| nha| cho toi| giup toi)?$/);
  if (change) {
    const start = command.indexOf(change[1]);
    return {kind:'productPrice',args:{name:trimEntity(source.slice(prefix+start,prefix+start+change[1].length)),price:numeric(change[2],change[3])}};
  }
  const stop = command.match(/^(?:xoa|ngung ban|tam ngung ban|ngung kinh doanh|an mon|an san pham)(?: mon| san pham)? (.+?)(?: (?:khoi menu|nhe|nha|cho toi|giup toi))*$/);
  if (stop && !/^(ma|nhan vien|tai khoan|ban|tang|danh muc|khuyen mai|don)\b/.test(stop[1])) {
    return {kind:'productStop',args:{name:trimEntity(source.slice(prefix+command.indexOf(stop[1]),prefix+command.indexOf(stop[1])+stop[1].length))}};
  }
  const create = command.match(/^(?:tao|them)(?: moi)? ma(?: giam gia| uu dai| khuyen mai)?(?: ten)? ["']?([\w-]{3,50})["']?(?: giam(?: gia)?| tri gia| voi muc giam)? (?:con )?(\d+(?:[.,]\d+)?|\d{1,3}(?:[.,]\d{3})+)\s*(%|phan tram|k|nghin|ngan|vnd|dong|d|₫)(?: nhe| nha| cho toi| giup toi)?$/);
  if (create) {
    const percentage = ['%','phan tram'].includes(create[3]);
    const discountValue = percentage ? Number(create[2].replace(',','.')) : numeric(create[2],create[3]);
    return {kind:'couponCreate',args:{code:create[1].toUpperCase(),discountType:percentage?'PERCENTAGE':'FIXED',discountValue}};
  }
  const bulk = command.match(/^(tat|vo hieu hoa|bat|kich hoat) (?:(?:het|tat ca|nhung|cac) )*ma(?: giam gia)? (?:giam )?(?:tren|lon hon|hon) (\d+(?:[.,]\d+)?)\s*(?:%|phan tram)(?: nhe| nha| cho toi| giup toi)?$/);
  if (bulk) return {kind:'couponToggle',args:{enabled:['bat','kich hoat'].includes(bulk[1]),above:Number(bulk[2].replace(',','.'))}};
  const toggle = command.match(/^(bat|tat|kich hoat(?: lai)?|vo hieu hoa|ngung ap dung|mo(?: lai)?) ma(?: giam gia| uu dai| khuyen mai)? ["']?([\w-]{3,50})["']?(?: nhe| nha| cho toi| giup toi)?$/);
  if (toggle) return {kind:'couponToggle',args:{code:toggle[2].toUpperCase(),enabled:!['tat','vo hieu hoa','ngung ap dung'].includes(toggle[1])}};
  return null;
}

function productCandidates(rows, name) {
  const target = typeof name === 'string' ? nameKey(name) : '';
  if (!target) return rows.slice(0,50);
  const exact = rows.filter(row => nameKey(row.name) === target);
  return (exact.length ? exact : rows.filter(row => nameKey(row.name).includes(target))).slice(0,50);
}

function conditionLabels(conditions = {}, productNames = new Map()) {
  const labels = [];
  if (conditions.studentOnly) labels.push('Chỉ sinh viên, thu ngân cần xác minh');
  if (conditions.firstOrderOnly) labels.push('Chỉ đơn đầu tiên của khách đã chọn');
  if (conditions.startTime) labels.push('Từ ' + conditions.startTime + ' đến ' + conditions.endTime + ' theo giờ Việt Nam');
  if (conditions.combo?.length) labels.push('Đủ combo: ' + conditions.combo.map(({productId,quantity}) =>
    quantity + ' × ' + (productNames.get(productId) || 'món được chỉ định')).join(', '));
  if (conditions.minQuantity) labels.push('Từ ' + conditions.minQuantity + ' món');
  if (conditions.minSubtotal) labels.push('Tạm tính từ ' + formatVND(conditions.minSubtotal));
  if (conditions.maxDiscountPercent) labels.push('Tổng mức giảm tối đa ' + conditions.maxDiscountPercent + '%');
  return labels;
}

async function resolveConditions(db, organizationId, input) {
  if (Array.isArray(input?.combo)) {
    check(input.combo.every(item => item && typeof item === 'object' &&
      Object.keys(item).every(key=>['name','productId','quantity'].includes(key)) &&
      !(Object.hasOwn(item,'name') && Object.hasOwn(item,'productId'))), 'Thông tin món trong combo không hợp lệ.');
  }
  if (!Array.isArray(input?.combo) || !input.combo.some(item => item?.name !== undefined)) {
    const conditions = normalizeConditions(input);
    await validateComboProducts(db, organizationId, conditions);
    return conditions;
  }
  check(input.combo.length <= 20, 'Combo có quá nhiều mục.');
  const rows = await db.product.findMany({
    where:{organizationId,isActive:true,category:{organizationId,isActive:true}},
    select:{id:true,name:true},
  });
  const combo = input.combo.map(item=>{
    if (!Object.hasOwn(item || {},'name')) return item;
    check(Object.keys(item).every(key=>['name','quantity'].includes(key)) && typeof item.name === 'string' && item.name.trim(),
      'Thông tin món trong combo không hợp lệ.');
    const options = rows.filter(row=>nameKey(row.name) === nameKey(item.name));
    check(options.length === 1,'Hãy dùng đúng tên một món đang bán trong combo.');
    return {productId:options[0].id,quantity:item.quantity};
  });
  const conditions = normalizeConditions({...input,combo});
  await validateComboProducts(db, organizationId, conditions);
  return conditions;
}

function checkRequestedConditions(message, conditions) {
  const original = normalized(message);
  const caps = [...original.matchAll(/(?:toi da|khong qua|khong vuot(?: qua)?|tran giam)\s+(\d+(?:[.,]\d+)?)\s*%/g)]
    .map(match=>Number(match[1].replace(',','.')));
  const explicitWindow = original.match(/\b(\d{1,2})(?:\s*[:h]\s*(\d{2})|\s*h|\s+gio)\s*(?:den|toi|[-–])\s*(\d{1,2})(?:\s*[:h]\s*(\d{2})|\s*h|\s+gio)\b/);
  const required = [
    [/sinh vien|the sinh vien/, conditions.studentOnly],
    [/don (?:hang )?dau tien|khach (?:hang )?moi/, conditions.firstOrderOnly],
    [/khung gio|\b\d{1,2}[:h]\d{0,2}(?:\s|[-–]|$)|\b\d{1,2}\s+gio\s+(?:den|toi)\s+\d/, conditions.startTime && conditions.endTime],
    [/\bcombo\b/, conditions.combo?.length],
    [/(?:toi thieu|tu)\s+\d+\s+mon/, conditions.minQuantity],
    [/(?:don|hoa don|tam tinh)\s+(?:tu|toi thieu)\s+\d+/, conditions.minSubtotal],
  ];
  check(!required.some(([pattern,present])=>pattern.test(original) && !present),
    'Bản nháp đang thiếu điều kiện trong yêu cầu. Hãy diễn đạt lại điều kiện trước khi tạo mã.');
  check(!caps.length || (conditions.maxDiscountPercent && conditions.maxDiscountPercent <= Math.min(...caps)),
    'Bản nháp chưa giữ đúng trần giảm giá trong yêu cầu.');
  if (explicitWindow) {
    const toTime = (hour,minute) => hour.padStart(2,'0') + ':' + (minute ?? '00');
    check(conditions.startTime === toTime(explicitWindow[1],explicitWindow[2]) &&
      conditions.endTime === toTime(explicitWindow[3],explicitWindow[4]),
      'Khung giờ trong bản nháp chưa khớp yêu cầu.');
  }
  check(!/moi tai khoan|moi khach mot lan|\bngay het han\b|het han vao|gioi han (?:luot|so lan)|(?:thu hai|chu nhat)|tang mien phi|mien phi van chuyen|\b(?:den|het) ngay \d|(?:chi|rieng) (?:cho|danh cho) (?:khach vip|thanh vien|nhan vien)/.test(original),
    'Mã giảm giá hiện chưa hỗ trợ đầy đủ điều kiện này.');
}

async function preview(db, organizationId, kind, args) {
  if (kind === 'productPrice' || kind === 'productStop') {
    const rows = await db.product.findMany({
      where:{organizationId,isActive:true},select:{id:true,name:true,price:true,isActive:true},orderBy:{name:'asc'},
    });
    const matches = productCandidates(rows,args.name);
    check(matches.length,'Không tìm thấy món đang bán phù hợp. Bạn nhập lại tên món nhé.',404);
    const snapshot = matches.map(({id,name,price}) => ({id,name,price:Number(price)}));
    const fields = [select('productId','Món',matches.length===1 ? matches[0].id : '',
      snapshot.map(({id,name,price})=>({value:id,label:name+' · '+formatVND(price)})))];
    if (kind === 'productPrice') fields.push({...amount('price','Giá mới (₫)',args.price),min:1,step:1});
    return {kind,title:kind==='productPrice'?'Đổi giá món':'Ngừng bán món',fields,snapshot,
      confirmLabel:kind==='productPrice'?'Xác nhận đổi giá':'Xác nhận ngừng bán',
      warning:kind==='productStop'?'Món sẽ ẩn khỏi menu bán hàng. Lịch sử đơn hàng vẫn được giữ.':undefined};
  }
  if (kind === 'couponCreate') {
    const conditions = await resolveConditions(db, organizationId, args.conditions ?? {});
    checkRequestedConditions(args.originalMessage || '', conditions);
    if (args.discountValue !== undefined) validateCouponValue(args.discountType || 'PERCENTAGE', args.discountValue, conditions);
    const rows = conditions.combo?.length ? await db.product.findMany({
      where:{organizationId,id:{in:conditions.combo.map(item=>item.productId)}},select:{id:true,name:true},
    }) : [];
    const labels = conditionLabels(conditions,new Map(rows.map(row=>[row.id,row.name])));
    return {kind,title:'Tạo mã giảm giá',fields:[
      {name:'code',label:'Mã giảm giá',type:'text',value:codeKey(args.code)},
      select('discountType','Cách giảm',args.discountType || 'PERCENTAGE',types),
      {...amount('discountValue','Mức giảm',args.discountValue),step:0.01},
    ], snapshot:{conditions}, confirmLabel:'Xác nhận tạo mã',
    warning:['Mã sẽ được bật sau khi tạo.', ...labels].join('\n')};
  }
  check(kind==='couponToggle','Thao tác chưa được hỗ trợ.');
  const enabled = args.enabled;
  const above = args.above;
  const bulk = above !== undefined;
  const threshold = bulk ? {discountType:'PERCENTAGE',discountValue:{gt:above},isActive:!enabled} : {};
  if (bulk) check(typeof above === 'number' && Number.isFinite(above) && above>=0 && above<=100 && typeof enabled === 'boolean','Ngưỡng phần trăm không hợp lệ.');
  const code = codeKey(args.code);
  const rows = await db.coupon.findMany({
    where:{organizationId,...threshold,...(code && !bulk ? {code} : {})},orderBy:{code:'asc'},take:bulk?51:50,
    select:{id:true,code:true,isActive:true,discountType:true,discountValue:true},
  });
  check(rows.length,'Không tìm thấy mã giảm giá phù hợp.',404);
  check(rows.length<=50,'Có hơn 50 mã phù hợp. Hãy thu hẹp ngưỡng hoặc thao tác từng mã.');
  const snapshot = rows.map(row=>({...row,discountValue:Number(row.discountValue)}));
  const state = row => row.isActive ? 'Đang bật' : 'Đã tắt';
  const fields = bulk ? [] : [
    select('couponId','Mã giảm giá',rows.length===1?rows[0].id:'',
      rows.map(row=>({value:row.id,label:row.code+' · '+state(row)}))),
    select('enabled','Trạng thái sau thay đổi',enabled===undefined?'':String(enabled),states),
  ];
  const verb = enabled ? 'bật' : 'tắt';
  return {kind,title:bulk?'Đổi trạng thái '+rows.length+' mã giảm giá':'Đổi trạng thái mã giảm giá',
    fields,snapshot,bulk:bulk ? {enabled} : undefined,
    confirmLabel:bulk?'Xác nhận '+verb+' '+rows.length+' mã':'Xác nhận trạng thái',
    warning:bulk ? 'Sẽ '+verb+' các mã '+snapshot.map(row=>row.code+' ('+row.discountValue+'%)').join(', ')+'.' : undefined};
}

async function execute(tx, organizationId, kind, values, draft) {
  if (kind === 'productPrice' || kind === 'productStop') {
    const item = draft?.snapshot?.find(row=>row.id===values.productId);
    check(item,'Hãy chọn sản phẩm trong bản nháp.');
    const price = values.price;
    if (kind==='productPrice') check(Number.isSafeInteger(price) && price>0 && price<=maxAmount,'Giá phải là số nguyên đồng dương hợp lệ.');
    const {count} = await tx.product.updateMany({
      where:{id:item.id,organizationId,isActive:true,name:item.name,price:item.price},
      data:kind==='productPrice'?{price}:{isActive:false},
    });
    check(count===1,'Món đã thay đổi. Hãy tạo bản nháp mới.',409);
    return {text:kind==='productPrice' ? 'Đã đổi giá '+item.name+' thành '+formatVND(price)+'.' : 'Đã ngừng bán '+item.name+'.'};
  }
  if (kind==='couponCreate') {
    const code = codeKey(values.code);
    const {discountType,discountValue} = values;
    check(/^[A-Z0-9_-]{3,50}$/.test(code),'Mã phải có 3–50 ký tự chữ, số, dấu gạch dưới hoặc gạch ngang.');
    check(types.some(type=>type.value===discountType),'Chọn cách giảm hợp lệ.');
    const percentage = discountType==='PERCENTAGE';
    const conditions = draft?.snapshot?.conditions ?? {};
    check(typeof discountValue === 'number', 'Mức giảm phải là số hợp lệ.');
    validateCouponValue(discountType, discountValue, conditions);
    await validateComboProducts(tx, organizationId, conditions);
    try {
      await tx.coupon.create({data:{organizationId,code,discountType,discountValue,conditions}});
    } catch (error) {
      if(error.code==='P2002') check(false,'Mã giảm giá đã tồn tại trong quán.',409);
      throw error;
    }
    return {text:'Đã tạo mã '+code+' giảm '+(percentage?discountValue+'%':formatVND(discountValue))+'.'};
  }
  check(kind==='couponToggle','Thao tác chưa được hỗ trợ.');
  const items = draft?.bulk ? draft.snapshot : draft?.snapshot?.filter(row=>row.id===values.couponId);
  check(items?.length,'Hãy chọn mã trong bản nháp.');
  const enabled = draft?.bulk ? draft.bulk.enabled : values.enabled==='true';
  if (!draft?.bulk) check(['true','false'].includes(values.enabled),'Hãy chọn bật hoặc tắt.');
  const {count} = await tx.coupon.updateMany({where:{organizationId,OR:items},data:{isActive:enabled}});
  check(count===items.length,'Mã giảm giá đã thay đổi. Hãy tạo bản nháp mới.',409);
  return {text:'Đã '+(enabled?'bật':'tắt')+' '+items.map(row=>row.code).join(', ')+'.'};
}

module.exports = {parse,preview,execute,conditionLabels};
