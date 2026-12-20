const { inventoryReport, availability } = require('../inventory');
const { bomAnalysis } = require('./bomAnalysis');
const { pricingData, channelNames, validPrice } = require('./menuPricing');

const normalize = value => String(value).toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu, '').replaceAll('đ', 'd');
const inventoryTopic = message => /\b(kho|bom|cong thuc pha che|ton kho|nguyen lieu|nguyen vat lieu|dinh luong|gia von|hao hut|kiem ke|nhap hang|nha cung cap|hoa don (?:nhap|mua)|phieu nhap|ban thanh pham|chenh lech kiem ke|cong no nha cung cap|ty le gia von|bien dong gia nhap|chi phi bao bi|chi phi phan bo)\b/.test(normalize(message));
const availabilityTopic = message => /\b(het hang|het nguyen lieu|du nguyen lieu|thieu nguyen lieu|kiem tra ton|ton kho|con (?:du|the pha|the ban|bao nhieu))\b/.test(normalize(message));
const recipeTopic = message => /\b(cong thuc|dinh luong|can bao nhieu|pha [0-9]+)\b/.test(normalize(message));
const amount = (value, label) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 }).format(Number(value)) + ' ' + label;
const materialAction = message => {
  const query = normalize(message);
  return !/\b(khong (?:tao|them|lap|ghi|luu|cap nhat|sua)|gia su|mo phong|de xuat|goi y)\b/.test(query) &&
    /\b(?:(?:tao|them|lap|ghi|luu|cap nhat|thiet lap|cai|viet|chinh|sua|trich xuat) (?:giup (?:toi|minh) )?(?:ban nhap |mot |moi )?(?:nguyen lieu|nguyen vat lieu|phieu nhap|phieu hao hut|cong thuc|dinh luong|bom)|(?:ghi|ghi nhan|lap) (?:phieu )?hao hut|nhap kho (?:giup|cho|\d))\b/.test(query);
};

function rankedPurchases(materials, budget) {
  let remaining = budget;
  const items = [];
  const ranks = [...materials].sort((a,b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity));
  for (const material of ranks) {
    const {cost, suggested, name, unit} = material;
    if (cost <= 0 || suggested <= 0) continue;
    const factor = Number(material.factor) || 1;
    const packs = Math.min(Math.ceil(suggested / factor), Math.floor(remaining / (factor * cost)));
    if (packs <= 0) continue;
    const qty = packs * factor;
    const value = qty * cost;
    remaining -= value;
    items.push({name, unit, qty, cost:value, purchaseQuantity:packs, purchaseUnit:material.buyUnit || unit});
  }
  return {items, budget, total:budget - remaining, remaining};
}

function auditRecipes(report, search, input) {
  const products = new Map(report.products.filter(product => product.isActive).map(product => [product.id, product]));
  const materials = new Map(report.materials.map(material => [material.id, material]));
  const recipes = report.recipes.filter(recipe => {
    const product = products.get(recipe.productId);
    return recipe.active && product && (!search || normalize(product.name).includes(search));
  });
  const documented = [];
  const missing = [];
  for (const recipe of recipes) {
    const product = products.get(recipe.productId);
    const lines = recipe.lines.map(line => {
      const material = materials.get(line.materialId);
      return {name:material?.name, qty:line.qty, unit:material?.unit, unitCost:material?.cost,
        usagePerDay:material?.dailyUse,
        lineCost:material?.cost > 0 ? Math.round(line.qty * material.cost * 100) / 100 : null};
    });
    const price = Number(product.price);
    const cost = Number(recipe.cost);
    const row = {name:product.name, variant:recipe.variant, price, lines};
    if (!(price > 0) || !Number.isFinite(cost) || !lines.length || lines.some(line => line.lineCost == null)) {
      missing.push({name:row.name, variant:row.variant, missingPrice:!(price > 0),
        missingCosts:lines.filter(line => line.lineCost == null).map(line => line.name)});
      continue;
    }
    const costPercent = cost / price * 100;
    documented.push({...row, cost, costPercent, grossProfit:price-cost, grossMarginPercent:100-costPercent});
  }
  const {aboveCostPercent, recipeOffset=0} = input;
  const matching = documented.filter(row => aboveCostPercent == null || row.costPercent > aboveCostPercent)
    .sort((a,b) => b.costPercent-a.costPercent);
  const pageSize = 40;
  return {scanned:recipes.length, evaluable:documented.length, missing:missing.slice(0,pageSize),
    missingCount:missing.length, aboveCostPercent, matched:matching.length, offset:recipeOffset,
    nextOffset:recipeOffset+pageSize < matching.length ? recipeOffset+pageSize : null,
    rows:matching.slice(recipeOffset,recipeOffset+pageSize)};
}

function stockData(report, topics, input, options) {
  const {materials, recipes, products, sales, summary} = report;
  const result = { summary, forecastDays:report.forecastDays, usageHistoryDays:14 };
  const search = normalize(input.search ?? '').trim();
  if (topics.includes('recipeAudit')) result.recipeAudit = auditRecipes(report, search, input);
  if (topics.includes('bomPricing') && report.bom5) result.bomPricing = pricingData(report, search, input);
  if (topics.includes('bomMarket') && report.bom4) {
    const {materials,dishes,fees,target,overhead}=report.bom4;
    const rows=[
      ...dishes.filter(d=>!search||normalize(d.name).includes(search)).map(d=>({...d,lines:search?d.lines:undefined})),
      ...materials.filter(m=>!search||normalize([m.name,...m.quotes.map(q=>q.vendor+' '+q.brand)].join(' ')).includes(search))
        .map(m=>({...m,reference:m.reference?.url||null})),
    ];
    const offset=input.recipeOffset||0;
    result.bomMarket={fees,target,overhead,simulation:true,total:rows.length,rows:rows.slice(offset,offset+10),
      nextOffset:rows.length>offset+10?offset+10:null};
  }
  const stock = search ? materials.filter(m=>normalize(m.name).includes(search) || normalize(m.code).includes(search)) : materials;
  const costChange = Number(input.costChange);
  if (topics.includes('stock') || topics.includes('forecast')) {
    result.materials = stock.slice(0,60).map(({name,code,category,unit,buyUnit,stock,reserved,available,min,cost,dailyUse,daysLeft,suggested,lots})=>
      ({name,code,category,unit,buyUnit,stock,reserved,available,min,cost,dailyUse,daysLeft,suggested,
        expiries:lots.filter(l=>l.expiry).slice(0,5).map(l=>({expiry:l.expiry,qty:l.qty}))}));
  }
  if (topics.includes('cost') || topics.includes('recipe')) {
    const productById = new Map(products.map(p=>[p.id,p]));
    const byId = new Map(materials.map(m=>[m.id,m]));
    const prices = Boolean(search) && Number.isFinite(costChange) && costChange >= -100 && costChange <= 1000;
    result.recipes = recipes.filter(r=>r.active).map(r=>{
      const product = productById.get(r.productId);
      const material = byId.get(r.materialId);
      const name = product?.name ?? material?.name;
      if (!name || (search && !normalize(name).includes(search) && !r.lines.some(l=>normalize(byId.get(l.materialId)?.name).includes(search)))) return null;
      const base = Number(r.cost);
      const impacted = r.lines.reduce((sum,l)=>{
        const material = byId.get(l.materialId);
        return search && normalize(material?.name).includes(search) ? sum + Number(l.qty) * Number(material.cost) : sum;
      }, 0);
      const adjusted = prices ? base + impacted * costChange / 100 : null;
      const targetCost = adjusted ?? base;
      const target = Number(input.targetCostPercent);
      return {name,variant:r.variant,available:r.available,cost:base,price:product?.price,
        grossMargin:product ? Number(product.price) - base : undefined,
        adjustedCost:adjusted,
        priceAtTargetCost:target > 0 && target <= 100 ? Math.ceil(targetCost * 100 / target) : undefined,
        lines:topics.includes('recipe') ? r.lines.map(l=>({name:byId.get(l.materialId)?.name,qty:l.qty,unit:byId.get(l.materialId)?.unit})) : undefined};
    }).filter(Boolean).slice(0,50);
    if (topics.includes('cost')) result.sales = sales.slice(0,40).map(row=>({
      name:productById.get(row.productId)?.name, variant:row.variant, qty:row.qty, revenue:Number(row.revenue), cost:Number(row.cost),
      grossMargin:Number(row.revenue)-Number(row.cost),
    }));
  }
  if (topics.includes('waste')) {
    const byId = new Map(materials.map(m=>[m.id,m]));
    const totals = new Map();
    const cutoff = Date.now() - 30*86400000;
    for (const item of report.movements) {
      if (Date.parse(item.date) < cutoff ||
          !(['WASTE','CANCEL'].includes(item.kind) || item.kind==='COUNT' && Number(item.qty)<0)) continue;
      if (search && !normalize(byId.get(item.materialId)?.name).includes(search)) continue;
      const key = item.materialId + ':' + item.kind;
      const entry = totals.get(key) ?? {name:byId.get(item.materialId)?.name,unit:byId.get(item.materialId)?.unit,kind:item.kind,qty:0,value:0};
      entry.qty += Math.abs(Number(item.qty));
      entry.value += Math.abs(Number(item.qty))*Number(item.cost);
      totals.set(key,entry);
    }
    result.waste = [...totals.values()].sort((a,b)=>b.value-a.value).slice(0,30);
  }
  if (topics.includes('purchase') && Number(input.budget) > 0) result.purchase = rankedPurchases(stock, Number(input.budget));
  return {...result,...bomAnalysis(report, topics, input, options)};
}

const inventoryTool = {type:'function', function:{
  name:'lookup_inventory',
  description:'Đọc kho hiện tại, định lượng BOM, giá vốn và tiêu hao của quán. Tra nhiều nhóm cùng lúc. recipeAudit quét công thức theo ngưỡng giá vốn. priceDrift xem lịch sử giá và nhà cung cấp, margin xem lãi gộp nguyên liệu, production xem bán thành phẩm, outlook xem dự báo 7 ngày, audit xem chênh lệch kiểm kê, invoice xem hóa đơn mua và công nợ, reorderDraft soạn danh sách nhập nháp.',
  parameters:{type:'object',properties:{
    topics:{type:'array',items:{type:'string',enum:['warehouseReport','stock','forecast','cost','recipe','recipeAudit','bomMarket','bomPricing','waste','purchase','priceDrift','margin','production','outlook','audit','invoice','reorderDraft']}},
    search:{type:'string',description:'Tên hoặc mã cần lọc. Khi mô phỏng giá, dùng tên nguyên liệu tăng giá.'},
    days:{type:'number',enum:[7,30,90],description:'Khoảng ngày để xem lịch sử giá.'},
    includeInvoiceText:{type:'boolean',description:'Chỉ bật khi người dùng yêu cầu phân tích nội dung trích xuất của một hóa đơn được xác định bằng search.'},
    budget:{type:'number',description:'Ngân sách nhập hàng theo đồng.'},
    costChange:{type:'number',description:'Phần trăm thay đổi giá vốn của nguyên liệu theo search.'},
    targetCostPercent:{type:'number',description:'Tỷ lệ giá vốn mục tiêu tính theo phần trăm.'},
    aboveCostPercent:{type:'number',description:'Với recipeAudit, chỉ chọn công thức có tỷ lệ giá vốn lớn hơn ngưỡng này, ví dụ 35. Bỏ qua nếu cần xem mọi công thức.'},
    recipeOffset:{type:'integer',description:'Với recipeAudit, bomMarket hoặc bomPricing, dùng nextOffset để đọc tiếp, giữ nguyên bộ lọc.'},
    preset:{type:'string',enum:['today','yesterday','7d','30d','thisMonth','lastMonth','custom']},
    from:{type:'string',description:'YYYY-MM-DD'},to:{type:'string',description:'YYYY-MM-DD'},
    pricingChannel:{type:'string',enum:channelNames,description:'Với bomPricing, kênh bán trong mô phỏng sản lượng.'},
    trialPrice:{type:'integer',description:'Với bomPricing, giá bán giả định theo đồng để tính số lượng cần bán.'},
    baselineQty:{type:'integer',description:'Với bomPricing, số phần cơ sở do người dùng cung cấp. Mặc định dùng số phần ghi nhận tiêu hao 30 ngày.'},
  },required:['topics'],additionalProperties:false},
}};

async function inventoryLookup(db, organizationId, input, options={}) {
  const valid = inventoryTool.function.parameters.properties.topics.items.enum;
  if (!Array.isArray(input?.topics) || !input.topics.length || input.topics.length > valid.length ||
      input.topics.some(topic=>!valid.includes(topic))) return {text:'Hãy chọn nhóm dữ liệu kho cần xem.'};
  const invalid = {text:'Bộ lọc kho không hợp lệ.'};
  if (Object.keys(input).some(key=>!Object.hasOwn(inventoryTool.function.parameters.properties,key)) ||
      input.search != null && (typeof input.search !== 'string' || input.search.length > 120) ||
      input.days != null && ![7,30,90].includes(input.days) ||
      input.includeInvoiceText != null && typeof input.includeInvoiceText !== 'boolean' ||
      input.budget != null && (!Number.isFinite(input.budget) || !Number.isInteger(input.budget) || input.budget < 0 || input.budget > 1e12) ||
      input.costChange != null && (!Number.isFinite(input.costChange) || input.costChange < -100 || input.costChange > 1000) ||
      input.trialPrice != null && !validPrice(input.trialPrice) ||
      input.pricingChannel != null && !channelNames.includes(input.pricingChannel) ||
      input.baselineQty != null && (!Number.isSafeInteger(input.baselineQty) || input.baselineQty < 0 || input.baselineQty > 1e9) ||
      input.targetCostPercent != null && (!Number.isFinite(input.targetCostPercent) || input.targetCostPercent <= 0 || input.targetCostPercent > 100) ||
      input.aboveCostPercent != null && (!Number.isFinite(input.aboveCostPercent) || input.aboveCostPercent < 0 || input.aboveCostPercent > 10000) ||
      input.recipeOffset != null && (!Number.isInteger(input.recipeOffset) || input.recipeOffset < 0 || input.recipeOffset > 10000)) return invalid;
  const report = await (options.loadReport ? options.loadReport() : inventoryReport(db,organizationId));
  const result=stockData(report,input.topics,input,options);
  if(input.topics.includes('warehouseReport')){
    const {period,previous,summary,topStock,topUsage,estimatedUsage,products,orders,insights}=await require('../warehouseReport').report(db,organizationId,input,report);
    const offset=input.recipeOffset||0;
    const match=x=>!input.search||normalize(x.name).includes(normalize(input.search));
    const rows=products.filter(match);
    result.warehouseReport={period,previous,summary,topStock,topUsage,estimatedUsage,insights,
      products:rows.slice(offset,offset+15),orders:orders.slice(offset,offset+15),
      nextOffset:Math.max(rows.length,orders.length)>offset+15?offset+15:null};
  }
  return result;
}

async function staffStockTask(db, organizationId, body, history, offline) {
  const recipes = await availability(db, organizationId);
  if (!recipes.length) return {local:{text:'Quán chưa có công thức BOM nào để kiểm tra.'}};
  const products = await db.product.findMany({where:{organizationId,isActive:true,category:{organizationId,isActive:true}},
    select:{id:true,name:true}});
  const names = new Map(products.map(item=>[item.id,item.name]));
  const query = normalize(body.message);
  const matches = products.filter(({name})=>query.includes(normalize(name)));
  const selected = matches.length ? new Set(matches.map(p=>p.id)) : null;
  const listed = recipes.filter(recipe=>names.has(recipe.productId) && (!selected || selected.has(recipe.productId)))
    .slice(0,80).map(({productId, variant, available, lines})=>({name:names.get(productId),variant,available,
      lines:body.inventoryKitchen ? lines : undefined}));
  if (!listed.length) return {local:{text:'Món được hỏi chưa có công thức BOM đang áp dụng để kiểm tra.'}};
  const lines = listed.slice(0,12).map(x=>'- ' + x.name + (x.variant ? ' (' + x.variant + ')' : '') + ': ' +
    (body.inventoryKitchen ? x.lines.map(l=>amount(l.qty,l.unit) + ' ' + l.name).join(', ') : amount(x.available,'phần có thể pha')));
  const fallback = {text:lines.join('\n')};
  if (offline) return {local:fallback};
  return {
    system: body.inventoryKitchen ?
      'Bạn là trợ lý pha chế. Trả lời tiếng Việt theo đúng công thức, tên biến thể và đơn vị tính trong dữ liệu. Nhân số lượng theo số phần yêu cầu, không suy đoán định lượng ngoài định mức. Hỏi lại nếu có nhiều công thức cùng tên. Không sửa món, đơn, kho hoặc báo cáo.' :
      'Bạn là trợ lý kiểm tra lượng món có thể bán. Chỉ dùng số phần khả dụng trong dữ liệu BOM của quán. 0 nghĩa là hết nguyên liệu. Món không xuất hiện thì chưa đủ dữ liệu theo dõi kho. Các món có thể dùng chung nguyên liệu, không cam kết đủ nguyên liệu cho đơn nhiều loại món. Không sửa đơn hoặc kho. Đáp bằng tiếng Việt.',
    prompt:JSON.stringify({message:body.message, context:history.slice(-6), recipes:listed}),
    parse:raw=>({text:raw.trim() || fallback.text}), fallback,
  };
}

module.exports = { inventoryLookup, inventoryTool, inventoryTopic, availabilityTopic, recipeTopic, materialAction, staffStockTask, rankedPurchases, stockData };
