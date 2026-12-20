const { check } = require('./settings');
const { fold } = require('./recipeEdit');

const channelNames = ['onsite', 'takeaway', 'delivery'];
const validPrice = value => Number.isSafeInteger(value) && value > 0 && value <= 99999999999;

function priceIntent(message) {
  const query = fold(message);
  return !/^neu\b|\b(khong (?:can |muon )?(?:lap|doi|luu|ap dung)|dung (?:lap|doi|luu|ap dung)|gia su|chi xem|mo phong)\b/.test(query)
    && /\b(lap (?:ban )?nhap|chot|ap dung|doi|cap nhat|chinh)\b/.test(query)
    && /\b(gia ban|gia menu|doi gia|gia (?:nhung |cac )?mon|dinh gia|chinh gia)\b/.test(query);
}

function volumeScenario(row, assumptions, channel, newPrice, quantity) {
  const costs = row.channels?.[channel];
  const fees = assumptions.channels?.[channel];
  if (!fees || !Number.isFinite(costs?.direct)) return null;
  const net = (1 - fees.discount / 100) * (1 - (fees.platform + fees.payment + fees.tax) / 100);
  const before = row.price * net - costs.direct;
  const after = newPrice * net - costs.direct;
  const required = after > 0 && quantity > 0 && before > 0 ? Math.ceil(quantity * before / after) : null;
  return {channel, newPrice, baselineQty:quantity, oldContribution:before, newContribution:after,
    requiredQty:required, extraQty:required === null ? null : Math.max(0, required - quantity),
    assumption:'Giữ nguyên tổng chi phí cố định, cơ cấu kênh và chi phí trực tiếp mỗi phần.'};
}

function pricingData(report, search, input) {
  const { dishes, assumptions } = report.bom5;
  const sales = new Map();
  for (const row of report.sales ?? []) {
    const total = sales.get(row.productId) ?? {qty:0,revenue:0,cost:0};
    total.qty += Number(row.qty);
    total.revenue += Number(row.revenue);
    total.cost += Number(row.cost);
    sales.set(row.productId,total);
  }
  const offset = input.recipeOffset ?? 0;
  const rows = dishes.filter(d => !search || fold(d.name+' '+(d.segment||'')).includes(search));
  const pageSize = 12;
  return {assumptions, salesHistoryDays:30, salesScope:'Đơn đã ghi nhận tiêu hao BOM, gộp các kênh và biến thể.',
    total:rows.length, nextOffset:rows.length > offset+pageSize ? offset+pageSize : null,
    rows:rows.slice(offset,offset+pageSize).map(row=>{
      const recorded = sales.get(row.productId) ?? null;
      const channel = input.pricingChannel ?? 'takeaway';
      return {...row, sales30d:recorded,
        scenario:input.trialPrice == null ? undefined : volumeScenario(row,assumptions,channel,input.trialPrice,
          input.baselineQty ?? recorded?.qty ?? null)};
    })};
}

async function preview(db, organizationId, kind, args) {
  check(Object.keys(args).every(key=>key === 'items') && Array.isArray(args.items)
    && args.items.length > 0 && args.items.length <= 200,'Chọn từ 1 đến 200 món để duyệt giá.');
  const ids = new Set();
  for (const item of args.items) {
    check(item && typeof item.productId === 'string' && item.productId.length <= 100
      && Object.keys(item).every(key=>['productId','price','expectedPrice'].includes(key))
      && validPrice(item.price) && (item.expectedPrice === 0 || validPrice(item.expectedPrice)) && item.price !== item.expectedPrice
      && !ids.has(item.productId),'Món bị trùng hoặc giá không hợp lệ.');
    ids.add(item.productId);
  }
  const rows = await db.product.findMany({where:{organizationId,isActive:true,id:{in:[...ids]}},
    select:{id:true,name:true,price:true}});
  const byId = new Map(rows.map(row=>[row.id,row]));
  const items = args.items.map(({productId,price,expectedPrice})=>{
    const row = byId.get(productId);
    check(row && Number(row.price) === expectedPrice,'Món không còn được bán hoặc giá đã thay đổi. Hãy lập lại bản nháp.',409);
    return {productId,price,expectedPrice,name:row.name};
  });
  return {kind,title:'Duyệt giá bán '+items.length+' món',fields:[],
    groups:items.map(row=>({title:row.name,fieldNames:[],details:[row.expectedPrice.toLocaleString('vi-VN')+' → '+row.price.toLocaleString('vi-VN')+' đ']})),
    confirmLabel:'Áp dụng giá bán',snapshot:items};
}

async function execute(db, organizationId, kind, values, {snapshot,user}) {
  check(user.role === 'ADMIN' && user.organizationId === organizationId,'Bạn không có quyền đổi giá bán.',403);
  check(Object.keys(values).length === 0,'Giá bán phải khớp với bản nháp đã duyệt.');
  return require('../priceHistory').apply(db,user,snapshot);
}

module.exports = {priceIntent,pricingData,preview,execute,channelNames,validPrice};
