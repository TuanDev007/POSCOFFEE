const normalize = value => String(value ?? '').toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu, '').replaceAll('đ', 'd');

const isNumber = value => typeof value === 'number' && Number.isFinite(value);
const select = (row, keys) => Object.fromEntries(keys.filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]]));
const label = value => String(value ?? '').slice(0, 160);

function pickRows(rows, keys, matches, limit = 20) {
  const filtered = (rows ?? []).filter(matches);
  return { rows:filtered.slice(0, limit).map(row => select(row, keys)), matched:filtered.length };
}

function outlookData(report, matches) {
  const ranked = [...(report.outlook ?? [])].sort((a,b) => b.suggested - a.suggested);
  const {rows, matched} = pickRows(ranked,
    ['name','unit','available','suggested','supplier','unitCost','week'], row=>matches(row.name), 16);
  return {matched, rows};
}

function auditData(report, matches) {
  const {rows, reviews, sessions} = report.audit ?? {};
  return {
    inventory:pickRows([...(rows ?? [])].sort((a,b) => (b.lossValue ?? 0)-(a.lossValue ?? 0)),
      ['name','unit','opening','incoming','used','waste','closing','delta','lossValue','lossPercent','counted'], row=>matches(row.name)),
    reviews:pickRows(reviews,['name','unit','expected','actual','delta','lossValue','sessionId','status','date'],row=>matches(row.name)),
    sessions:(sessions ?? []).slice(0,12).map(row=>select(row,['id','openedAt','closedAt'])),
  };
}

function invoiceData(report, matches, input, allowDocuments) {
  const suppliers = new Map((report.suppliers ?? []).map(row=>[row.id,row.name]));
  const materials = new Map((report.materials ?? []).map(row=>[row.id,row.name]));
  const invoices = (report.invoicing?.invoices ?? []).filter(row=>
    matches(row.number, row.invoiceNumber, suppliers.get(row.supplierId), row.id));
  const oneInvoice = invoices.length === 1 && normalize(input.search).trim();
  return {matched:invoices.length, rows:invoices.slice(0,12).map(row => {
    const fields = select(row,['number','invoiceNumber','supplierName','invoiceDate','issuedAt','dueDate','status',
      'issuedOn','dueOn','total','paid','balance','outstanding','overdue','reconciliation','paidAmount','remaining','paymentStatus','reconciledAt']);
    fields.supplierName = suppliers.get(row.supplierId);
    fields.paid = (row.payments ?? []).reduce((sum,payment)=>sum+Number(payment.amount||0),0);
    if (oneInvoice) {
      fields.lines = (row.lines ?? []).slice(0,25).map(line=>({name:materials.get(line.materialId),...select(line,
        ['name','materialName','qty','unit','unitCost','amount','total','receivedQty','receivedUnitCost','receiptMismatch','difference','quantity','price'])}));
      if (allowDocuments && input.includeInvoiceText === true) {
        fields.extractedText = String(row.extractedText ?? '').replace(/\bsk-[\w-]{12,}/gi,'[đã ẩn]').slice(0,3500);
      }
    }
    return fields;
  })};
}

function purchaseDraft(report, matches, budget) {
  const {rows, matched} = outlookData(report,matches);
  const items = [];
  const pendingPrice = [];
  let spent = 0;
  for (const row of rows) {
    if (!isNumber(row.suggested) || row.suggested <= 0) continue;
    if (!isNumber(row.unitCost) || row.unitCost <= 0) {
      pendingPrice.push(label(row.name));
      continue;
    }
    const quantity = budget == null ? row.suggested :
      Math.max(0, Math.min(row.suggested, Math.floor((budget-spent)/row.unitCost)));
    if (!quantity) continue;
    const value = Math.round(quantity*row.unitCost);
    items.push({material:label(row.name),unit:label(row.unit),quantity,supplier:label(row.supplier),estimatedValue:value});
    spent += value;
  }
  return {status:'draft', matched, items, pendingPrice, estimatedTotal:spent, ...(budget == null ? {} : {budget, remaining:budget-spent})};
}

function costingData(report, matches, input, topics) {
  const {priceHistory, dishes, production, tree} = report.costing ?? {};
  const suppliers = new Map((report.suppliers ?? []).map(row=>[row.id,row.name]));
  const result = {};
  if (topics.includes('priceDrift')) {
    const days = input.days ?? 30;
    const cutoff = Date.now() - days*86400000;
    const histories = (priceHistory ?? []).filter(row=>matches(row.name))
      .sort((a,b)=>Math.abs(b.changePercent ?? 0)-Math.abs(a.changePercent ?? 0));
    result.priceHistory = {days, matched:histories.length, rows:histories.slice(0,15).map(row=>{
      const points = (row.points ?? []).filter(point=>Date.parse(point.date)>=cutoff)
        .sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
      const first = points[0];
      const last = points.at(-1);
      const changePercent = points.length > 1 && first.cost > 0 ? (last.cost-first.cost)/first.cost*100 : null;
      return {name:row.name,unit:row.unit,changePercent,entries:points.length, earliest:first?.date,
        latest:points.slice(-5).map(point=>({...select(point,['date','cost','qty']),supplier:suppliers.get(point.supplierId)})),
        supplierQuotes:(row.suppliers ?? []).slice(0,6).map(quote=>select(quote,['name','date','cost']))};
    })};
  }
  if (topics.includes('margin')) {
    result.dishes = pickRows([...(dishes ?? [])].sort((a,b)=>Number(b.overTarget)-Number(a.overTarget) ||
      (b.costPercent ?? 0)-(a.costPercent ?? 0)),
      ['name','variant','price','currentCost','productionCost','targetPercent','costPercent','suggestedPrice','overTarget','soldQty'],
      row=>matches(row.name,row.variant), 25);
    result.dishes.rows = result.dishes.rows.map(row=>({...row, grossMargin:row.price != null && row.currentCost != null ? row.price-row.currentCost : null}));
  }
  if (topics.includes('production')) {
    result.production = pickRows(production,['name','unit','batchYield','lossPercent','netYield','batches','plannedQty','maxBatches','allergens'],row=>matches(row.name),12);
    const plans = (production ?? []).filter(row=>matches(row.name)).slice(0,8);
    result.production.rows = result.production.rows.map((row,index)=>({...row,
      components:(plans[index]?.lines ?? []).slice(0,15).map(line=>({name:tree?.[line.materialId]?.name,unit:tree?.[line.materialId]?.unit,qty:line.qty}))
    }));
  }
  return result;
}

function bomAnalysis(report, topics, input, {allowDocuments=false}={}) {
  const term = normalize(input.search).trim();
  const matches = (...values) => !term || values.some(value=>normalize(value).includes(term));
  const result = costingData(report,matches,input,topics);
  if (topics.includes('outlook')) result.outlook = outlookData(report,matches);
  if (topics.includes('audit')) result.audit = auditData(report,matches);
  if (topics.includes('invoice')) result.invoice = invoiceData(report,matches,input,allowDocuments);
  if (topics.includes('reorderDraft')) result.reorderDraft = purchaseDraft(report,matches,input.budget);
  return result;
}

module.exports = { bomAnalysis, pickRows, normalize };

