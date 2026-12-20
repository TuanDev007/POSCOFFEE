const { normalized } = require('./reports');
const { check } = require('./settings');
const { conditionLabels } = require('./productCouponActions');

const couponPattern = /\b(ma giam|ma uu dai|phieu giam|coupon|voucher|ma khuyen mai|ma (?:co ten )?[a-z0-9_-]*\d[a-z0-9_-]*|ma [a-z][a-z0-9_-]+ (?:co |da |duoc |con |giam |bao nhieu))\b/;
const promotionPattern = /\b(chuong trinh khuyen mai|chuong trinh uu dai|khuyen mai|uu dai tu dong|giam gia tu dong|uu dai|promotion)\b/;
const inactivePattern = /\b(?:da tat|dang tat|ngung|het han|vo hieu|khong (?:con )?(?:hoat dong|ap dung|bat)|bat tat)\b/;
const activePattern = /\b(?:dang (?:hoat dong|bat|mo|ap dung|chay)|hien tai|con (?:hieu luc|dung duoc|ap dung)|hoat dong|co hieu luc|dang co|chua tat|hom nay)\b/;
const allPattern = /\b(?:tat ca|toan bo|ca hai|ca dang bat va da tat)\b/;
const historicalPattern = /\b(?:hom qua|hom kia|hom truoc|ngay mai|tuan truoc|thang truoc|nam truoc|nam ngoai|\d+ ngay qua)\b|\b\d{1,2}[/-]\d{1,2}\b/;
const limit = 25;
const bestPattern = /\b(loi nhat|giam (?:duoc )?(?:nhieu|manh|sau) nhat|tiet kiem nhat|tot nhat|hoi nhat|re nhat)\b/;
const subtotalPrompt = 'Đơn này bao nhiêu tiền trước giảm giá? Ví dụ 120k. Mình sẽ so sánh các mã đang bật theo số tiền thực tế được giảm.';
const amount = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

function directTopics(q) {
  const ids = [];
  if (couponPattern.test(q) || couponCode(q, [])) ids.push(bestPattern.test(q) ? 'bestCoupon' : 'coupons');
  // "Mã khuyến mãi" and "mã ưu đãi" are vouchers. A request may explicitly include both.
  const withoutCoupon = q.replace(/\bma (?:khuyen mai|uu dai)\b/g, '');
  if (promotionPattern.test(withoutCoupon)) ids.push('promotions');
  return ids;
}

function discountTopics(question, history = []) {
  const q = normalized(question);
  const direct = directTopics(q);
  if (direct.length) return direct;
  const last = history.at(-1);
  if (last?.role === 'assistant' && last.content === subtotalPrompt &&
      /^(?:(?:don|tam|khoang|la|het|gia|nay|minh|co)\s+)*[\d.,]+\s*(?:k|nghin|ngan|d|dong|vnd|₫)(?:\s+(?:nha|nhe|a|thoi|em|do))*[.!?]*$/.test(q.trim())) return ['bestCoupon'];
  const reference = /^(?:con\b|the\b|vay\b|chung\b|ma do\b|chuong trinh do\b|cac ma\b|co ma nao\b)/.test(q);
  const detail = /tat|bat|ap dung|hoat dong|hieu luc|su dung|dung|luot|tat ca|het han|giam/.test(q);
  if (!reference || !detail || /\b(doanh thu|nhan vien|so ban|don hang)\b/.test(q)) return [];
  const prior = history.slice(-8).reverse().find(item => item?.role === 'user' && typeof item.content === 'string');
  return prior ? directTopics(normalized(prior.content)) : [];
}

function statusFilter(q, hasName) {
  if (allPattern.test(q)) return {};
  if (inactivePattern.test(q)) return { isActive: false };
  if (activePattern.test(q) || !hasName) return { isActive: true };
  return {};
}

function subject(q, pattern) {
  const quoted = q.match(pattern);
  return quoted?.[1]?.trim();
}

function couponCode(question, history) {
  const q = normalized(question);
  const quoted = subject(q, /\bma(?: giam gia| uu dai| khuyen mai)?\s+["“'«]([^"”'»]+)["”'»]/);
  const numeric = q.match(/\bma(?: giam gia| uu dai| khuyen mai)?\s+([a-z0-9_-]*\d[a-z0-9_-]*)(?=\s|[?.!,]|$)/)?.[1];
  const named = q.match(/\bma(?: giam gia| uu dai| khuyen mai)?\s+([a-z][a-z0-9_-]{2,})(?=\s+(?:co\b|da\b|duoc\b|con\b|giam\b|bao nhieu\b)|[?.!,]|$)/)?.[1];
  const reserved = /\b(?:giam|khuyen|uu|giam gia|gi|nao|do|nay|hoat|dang|tren|trong|hien|tat|khac)\b/;
  const code = quoted || numeric || (named && !reserved.test(named) ? named : undefined);
  if (code) return code;
  if (/\bma (?:do|nay)\b/.test(q)) {
    const prior = history.slice(-8).reverse().find(item => item?.role === 'user' && typeof item.content === 'string');
    return prior && couponCode(prior.content, []);
  }
}

function label(row, status) {
  if (status.isActive === false) return row + ' đã tắt';
  if (status.isActive === true) return row + ' đang hoạt động';
  return row;
}

function result(items, title, render) {
  if (!items.length) return { text: 'Hiện chưa có ' + title + '.' };
  const rows = items.slice(0, limit).map(row => '- ' + render(row));
  if (items.length > limit) rows.push('Còn kết quả khác. Hãy hỏi theo tên hoặc trạng thái để thu hẹp.');
  return { text: title[0].toUpperCase() + title.slice(1) + '\n' + rows.join('\n') };
}

function discount(row) {
  return amount.format(Number(row.discountValue)) + (row.discountType === 'PERCENTAGE' ? '%' : ' ₫');
}

async function coupons(db, organizationId, question, history = []) {
  check(typeof organizationId === 'string' && organizationId.trim(), 'Thiếu cơ sở.', 403);
  const q = normalized(question);
  if (historicalPattern.test(q)) return { text: 'Hệ thống chưa lưu lịch sử bật/tắt mã giảm giá theo ngày. Mình có thể tra trạng thái hiện tại và tổng lượt sử dụng.' };
  const code = couponCode(question, history);
  const status = statusFilter(q, code);
  const rows = await db.coupon.findMany({
    where: { organizationId, ...status, ...(code ? { code: { equals: code, mode: 'insensitive' } } : {}) },
    select: { code: true, discountType: true, discountValue: true, usageCount: true, isActive: true, conditions: true },
    orderBy: { code: 'asc' },
    take: limit + 1,
  });
  const productIds = [...new Set(rows.flatMap(row => (row.conditions?.combo || []).map(item => item.productId)))];
  const products = productIds.length ? await db.product.findMany({
    where:{organizationId,id:{in:productIds}},select:{id:true,name:true,isActive:true},
  }) : [];
  const productNames = new Map(products.map(row=>[row.id,row.name + (row.isActive ? '' : ' (đã ngừng bán)')]));
  return result(rows, label(code ? 'mã giảm giá ' + code.toUpperCase() : 'mã giảm giá', status), row => {
    const restrictions = conditionLabels(row.conditions,productNames);
    return row.code + ' — giảm ' + discount(row) + ', ' + label('', { isActive: row.isActive }).trim() +
      ', ' + row.usageCount + ' lượt sử dụng' + (restrictions.length ? '. Điều kiện: ' + restrictions.join('; ') : '');
  });
}

function promotionLine(row, organizationId) {
  const productName = row.product?.organizationId === organizationId ? row.product.name : '';
  const target = row.applyTo === 'PRODUCT' ? (productName || 'sản phẩm') : 'đơn hàng';
  const detail = ['giảm ' + discount(row), 'áp dụng cho ' + target];
  if (row.minQuantity != null) detail.push('từ ' + row.minQuantity + ' sản phẩm');
  if (row.minOrderAmount != null) detail.push('đơn từ ' + amount.format(Number(row.minOrderAmount)) + ' ₫');
  detail.push(label('', { isActive: row.isActive }).trim());
  return row.name + ' — ' + detail.join(', ');
}

async function promotions(db, organizationId, question) {
  check(typeof organizationId === 'string' && organizationId.trim(), 'Thiếu cơ sở.', 403);
  const q = normalized(question);
  if (historicalPattern.test(q)) return { text: 'Hệ thống chưa lưu lịch sử bật/tắt chương trình khuyến mãi theo ngày. Mình có thể tra trạng thái và điều kiện hiện tại.' };
  const name = subject(question, /["“'«]([^"”'»]+)["”'»]/);
  const status = statusFilter(q, name);
  const rows = await db.promotion.findMany({
    where: { organizationId, ...status, ...(name ? { name: { equals: name, mode: 'insensitive' } } : {}) },
    select: { name: true, applyTo: true, minQuantity: true, minOrderAmount: true, discountType: true,
      discountValue: true, isActive: true, product: { select: { name: true, organizationId: true } } },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: limit + 1,
  });
  return result(rows, label(name ? 'chương trình khuyến mãi ' + name : 'chương trình khuyến mãi', status),
    row => promotionLine(row, organizationId));
}

async function bestCoupon(db, organizationId, question) {
  check(typeof organizationId === 'string' && organizationId.trim(), 'Thiếu cơ sở.', 403);
  const q = normalized(question);
  if (historicalPattern.test(q)) return {text:'Mình chỉ so sánh được các mã đang hoạt động.'};
  const values = [...q.matchAll(/(?<![\w.,])(\d{1,3}(?:[.,]\d{3})+|\d+)\s*(k\b|nghin\b|ngan\b|d\b|dong\b|vnd\b|₫)/g)];
  const subtotal = values.length === 1 && Number(values[0][1].replace(/[.,]/g, '')) *
    (['k','nghin','ngan'].includes(values[0][2]) ? 1000 : 1);
  if (!Number.isSafeInteger(subtotal) || subtotal <= 0) {
    return {text:subtotalPrompt};
  }
  const rows = await db.coupon.findMany({
    where: { organizationId, isActive:true }, select:{ code:true, discountType:true, discountValue:true, conditions:true },
    orderBy:{ code:'asc' }
  });
  if (!rows.length) return {text:'Hiện chưa có mã giảm giá đang hoạt động.'};
  const savings = row => Math.min(subtotal, Math.round(row.discountType === 'PERCENTAGE'
    ? subtotal * Number(row.discountValue) / 100 : Number(row.discountValue)));
  const eligible = [];
  const unverified = [];
  for (const row of rows) {
    const conditions = row.conditions ?? {};
    if (conditions.minSubtotal > subtotal) continue;
    const subtotalOnly = Object.keys(conditions).every(key => key === 'minSubtotal');
    (subtotalOnly ? eligible : unverified).push(row);
  }
  const best = eligible.reduce((a,b) => !a || savings(a) < savings(b) ? b : a, null);
  const recommendation = best ? 'Với đơn ' + amount.format(subtotal) + ' ₫, mã ' + best.code + ' giúp tiết kiệm ' +
    amount.format(savings(best)) + ' ₫, còn ' + amount.format(subtotal - savings(best)) + ' ₫ trước các điều chỉnh khác.'
    : 'Chưa có mã xác định được mức giảm chỉ từ tạm tính đơn hàng này.';
  const caveat = unverified.length ? ' Các mã ' + unverified.slice(0,limit).map(row=>row.code).join(', ') +
    ' cần xác minh thêm điều kiện tại quầy.' : '';
  return {text:recommendation + caveat};
}

const discounts = {
  bestCoupon: { description:'So sánh mã đang bật để chọn mã có lợi nhất cho đơn hàng.', run:bestCoupon },
  coupons: { description: 'Danh sách, mức giảm, trạng thái và lượt sử dụng của mã giảm giá hoặc voucher.', matches: couponPattern, run: coupons },
  promotions: { description: 'Danh sách, mức giảm, trạng thái và điều kiện của chương trình khuyến mãi tự động.', matches: promotionPattern, run: promotions },
};

module.exports = { discounts, discountTopics };
