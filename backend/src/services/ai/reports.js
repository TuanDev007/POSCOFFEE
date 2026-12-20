const DAY_MS = 86_400_000;
const VIETNAM_OFFSET_MS = 7 * 3_600_000;
const money = new Intl.NumberFormat('vi-VN', {
  currency: 'VND',
  style: 'currency',
  maximumFractionDigits: 0,
});
const quantity = new Intl.NumberFormat('vi-VN');

function normalized(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
}

function requireOrganization(organizationId) {
  if (typeof organizationId !== 'string' || !organizationId.trim()) {
    throw new Error('Thiếu thông tin cửa hàng để truy vấn báo cáo.');
  }
}

function vietnamMidnight(now) {
  return Math.floor((now + VIETNAM_OFFSET_MS) / DAY_MS) * DAY_MS - VIETNAM_OFFSET_MS;
}

function dayLabel(day) {
  const [, month, date] = new Date(day + VIETNAM_OFFSET_MS).toISOString().slice(0, 10).split('-');
  return `${date}/${month}`;
}

function monthStart(now, offset) {
  const local = new Date(now + VIETNAM_OFFSET_MS);
  return Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + offset, 1) - VIETNAM_OFFSET_MS;
}

function dateRange(phrase, now) {
  const today = vietnamMidnight(now);
  const namedDays = phrase.match(/\b(\d{1,3})\s*ngay\b/);
  if (namedDays) {
    const days = Number(namedDays[1]);
    if (days < 1 || days > 31) return null;
    const from = today - (days - 1) * DAY_MS;
    if (/\bky truoc \d{1,3}\s*ngay\b/.test(phrase)) {
      return { from: from - days * DAY_MS, to: now - days * DAY_MS, previousFrom: from - 2 * days * DAY_MS,
        previousTo: now - 2 * days * DAY_MS, label: `Kỳ ${days} ngày trước kỳ gần nhất` };
    }
    return { from, to: now, previousFrom: from - days * DAY_MS, previousTo: now - days * DAY_MS, label: `${days} ngày gần nhất` };
  }
  if (/\bthang (nay|truoc)\b/.test(phrase)) {
    const offset = phrase.includes('thang nay') ? 0 : -1;
    const from = monthStart(now, offset);
    const to = offset === 0 ? now : monthStart(now, 0);
    const previousFrom = monthStart(now, offset - 1);
    return {
      from,
      to,
      previousFrom,
      previousTo: offset === 0 ? Math.min(from, previousFrom + (to - from)) : from,
      label: offset === 0 ? 'Tháng này' : 'Tháng trước',
    };
  }
  if (/\btuan (nay|truoc)\b/.test(phrase)) {
    const monday = today - ((new Date(today + VIETNAM_OFFSET_MS).getUTCDay() + 6) % 7) * DAY_MS;
    const lastWeek = phrase.includes('tuan truoc') && !phrase.includes('tuan nay');
    const from = lastWeek ? monday - 7 * DAY_MS : monday;
    const to = lastWeek ? monday : now;
    return { from, to, previousFrom: from - 7 * DAY_MS, previousTo: to - 7 * DAY_MS, label: lastWeek ? 'Tuần trước' : 'Tuần này' };
  }
  if (/\b(hom qua|ngay hom qua)\b/.test(phrase) && !phrase.includes('hom nay')) {
    return { from: today - DAY_MS, to: today, previousFrom: today - 2 * DAY_MS, previousTo: today - DAY_MS, label: 'Hôm qua' };
  }
  return { from: today, to: now, previousFrom: today - DAY_MS, previousTo: now - DAY_MS, label: 'Hôm nay' };
}

function paidOrders(organizationId, from, to) {
  return { organizationId, status: 'PAID', createdAt: { gte: new Date(from), lt: new Date(to) } };
}

async function topProducts(db, organizationId, where, phrase, label) {
  const limit = Math.max(1, Math.min(10, Number(phrase.match(/\b(\d+) (?:mon|san pham)\b/)?.[1] || 5)));
  const byRevenue = /theo doanh thu|doanh thu cao|doanh thu (?:theo|tung|moi) (?:tung )?(?:mon|san pham)/.test(phrase);
  const field = byRevenue ? 'lineTotal' : 'quantity';
  const leaders = await db.orderLine.groupBy({
    by: ['productId'],
    where: { order: where, product: { organizationId } },
    _sum: byRevenue ? { lineTotal: true, quantity: true } : { quantity: true },
    orderBy: [{ _sum: { [field]: 'desc' } }, { productId: 'asc' }],
  });
  const unit = byRevenue ? 'đ' : 'món';
  if (!leaders.length) return { text: `${label} chưa có món nào trong đơn đã thanh toán.`, chart: [], unit };

  const cutoff = Number(leaders[Math.min(limit,leaders.length)-1]._sum[field]);
  const tied = leaders.filter(item => Number(item._sum[field]) === cutoff);
  const products = await db.product.findMany({
    where: { organizationId, id: { in: leaders.slice(0,limit).map(item => item.productId) } },
    select: { id: true, name: true, isActive:true, category:{select:{isActive:true}} },
  });
  const names = new Map(products.map(product => [product.id, product.name +
    (product.isActive === false || product.category?.isActive === false ? ' (ngừng bán)' : '')]));
  const chart = leaders.slice(0,limit).filter(item => names.has(item.productId))
    .map(item => ({ label: names.get(item.productId), value: Number(item._sum[field]) }));
  const format = byRevenue ? value => money.format(value) : value => `${quantity.format(value)} món`;
  const total = byRevenue ? leaders.reduce((sum, row) => sum + Number(row._sum.lineTotal), 0) : 0;
  const lines = chart.map((item, i) => {
    const value = item.label + ' — ' + format(item.value);
    if (!byRevenue) return value;
    const share = total > 0 ? ' · ' + (100 * item.value / total).toLocaleString('vi-VN', {maximumFractionDigits:2}) + '%' : '';
    return value + ' · ' + leaders[i]._sum.quantity + ' phần' + share;
  });
  if (byRevenue) lines.push('Tổng giá trị dòng món đã bán: ' + money.format(total) +
    '. Tỷ trọng tính trên tất cả dòng món, chưa phân bổ thuế và ưu đãi cấp đơn.');

  if (tied.length > 1) lines.push(`${tied.length} món đồng hạng ở mức ${format(cutoff)}.`);
  return {
    text: `${label} · xếp hạng theo ${byRevenue ? 'doanh thu dòng hàng' : 'số lượng bán'}\n${lines.join('\n')}`,
    chart,
    unit,
  };
}

async function leastSoldProducts(db, organizationId, where, label, limit) {
  const active = { organizationId, isActive: true, category: { organizationId, isActive: true } };
  const [products, totals] = await Promise.all([
    db.product.findMany({ where: active, select: { id: true, name: true } }),
    db.orderLine.groupBy({
      by: ['productId'], where: { order: where, product: active }, _sum: { quantity: true },
    }),
  ]);
  const quantities = new Map(totals.map(row => [row.productId, Number(row._sum.quantity ?? 0)]));
  const zero = products.filter(product => !quantities.get(product.id)).length;
  const chart = products.map(({ id, name }) => ({ label: name, value: quantities.get(id) ?? 0 }))
    .sort((a, b) => a.value - b.value || a.label.localeCompare(b.label, 'vi')).slice(0, limit);
  const text = chart.length
    ? [`${label} · các món hiện đang bán có số lượng bán thấp nhất (tính cả món chưa bán trong kỳ, chỉ đơn đã thanh toán)`,
      `${zero}/${products.length} món đang bán chưa bán được (${(zero*100/products.length).toFixed(2)}%).`,
      ...chart.map(row => `${row.label} — ${quantity.format(row.value)} món`)].join('\n')
    : 'Quán không có món đang bán để xếp hạng.';
  return { text, chart, unit: 'món' };
}

function comparisonText(previous, current, format) {
  const change = previous === 0 ? '' : ` (${new Intl.NumberFormat('vi-VN', {
    style: 'percent', signDisplay: 'always', maximumFractionDigits: 1,
  }).format((current - previous) / previous)})`;
  return `Kỳ trước tương ứng ${format(previous)}${change}`;
}

async function report(db, organizationId, message, now = Date.now()) {
  requireOrganization(organizationId);
  const phrase = normalized(message);
  if (/\b(loi nhuan|gia von|chi phi|theo gio|khung gio|nam nay|nam truoc|thang \d+)\b|\b\d{1,2}[/-]\d{1,2}\b/.test(phrase)) {
    return { text: 'Báo cáo AI hiện hỗ trợ doanh thu, số đơn đã thanh toán và món bán chạy theo ngày, tuần hoặc tháng.', chart: [] };
  }
  const range = dateRange(phrase, now);
  if (!range) return { text: 'Vui lòng chọn kỳ báo cáo từ 1 đến 31 ngày.', chart: [] };
  const { from, to, previousFrom, previousTo, label } = range;
  const where = paidOrders(organizationId, from, to);
  if (/\bban cham nhat\b/.test(phrase)) {
    const limit = Math.max(1, Math.min(10, Number(phrase.match(/\b(\d+) mon ban cham/)?.[1] || 5)));
    return leastSoldProducts(db, organizationId, where, label, limit);
  }
  if (/\b(doanh thu (?:theo|tung|moi) (?:tung )?(?:mon|san pham)|top|ban chay|ban nhieu nhat|mon noi bat|goi nhieu|dat nhieu|ua chuong|ban tot nhat|ban nhat)\b/.test(phrase)) {
    return topProducts(db, organizationId, where, phrase, label);
  }

  const byCount = /\b(bao nhieu don|so don)\b/.test(phrase) && !phrase.includes('doanh thu');
  const compare = /\b(so sanh|so voi|chenh lech|tang giam)\b/.test(phrase) ||
    (phrase.includes('hom nay') && phrase.includes('hom qua'));
  const [orders, previous] = await Promise.all([
    db.order.findMany({ where, select: { total: true, createdAt: true } }),
    compare ? db.order.aggregate({
      where: paidOrders(organizationId, previousFrom, previousTo),
      _count: { _all: true },
      _sum: { total: true },
    }) : null,
  ]);

  let revenue = 0;
  const days = new Map();
  for (let day = from; day < to || day === from; day += DAY_MS) days.set(day, 0);
  for (const order of orders) {
    const day = vietnamMidnight(order.createdAt.getTime());
    const amount = Number(order.total);
    revenue += amount;
    days.set(day, days.get(day) + (byCount ? 1 : amount));
  }

  const format = byCount ? value => `${quantity.format(value)} đơn` : value => money.format(value);
  const value = byCount ? orders.length : revenue;
  const previousValue = previous && (byCount ? previous._count._all : Number(previous._sum.total ?? 0));
  const chart = compare
    ? [{ label: 'Kỳ trước', value: previousValue }, { label, value }]
    : Array.from(days, ([day, total]) => ({ label: dayLabel(day), value: total }));
  const lines = [`${label} có ${quantity.format(orders.length)} đơn đã thanh toán, tổng ${money.format(revenue)}.`];
  if (compare) lines.push(comparisonText(previousValue, value, format));
  if (compare && !byCount) {
    const daysWithSales = [...days.values()].filter(total => total > 0).length;
    lines.push(`Kỳ trước có ${previous._count?._all ?? 0} đơn. ${daysWithSales}/${days.size} ngày kỳ này có doanh thu dương.`);
    if (!previousValue) lines.push('Kỳ trước bằng 0 nên không tính được tỷ lệ tăng trưởng.');
  }
  return { text: lines.join('\n'), chart, unit: byCount ? 'đơn' : 'đ' };
}

function advicePeriod(message, history) {
  const q = normalized(message);
  const revenue = /\b(doanh thu|doanh so|tien ban hang)\b/;
  const advice = /\b(giai phap|huong giai quyet|cach nao|lam (?:the )?nao|lam sao|nen lam|can lam|goi y|tu van|de xuat|chien luoc|ke hoach|bien phap|cach tang|cach cai thien|muon tang|giup .*tang|thu hut khach|day manh|cai thien|toi uu)\b/;
  const previous = history.slice(-8).reverse().find(h => h?.role === 'user' && typeof h.content === 'string');
  const prior = normalized(previous?.content || '');
  const followup = revenue.test(prior) && /\b(nen lam gi|lam sao de tang|giai phap nao|cai thien the nao|goi y cach tang)\b/.test(q);
  if (!(revenue.test(q) && advice.test(q)) && !followup) return null;
  const period = /\b(hom nay|bua nay|hom qua|tuan nay|tuan truoc|thang nay|thang truoc|\d+ ngay(?: qua| gan nhat)?)\b/;
  return q.match(period)?.[0] || (revenue.test(prior) && prior.match(period)?.[0]) || '7 ngay qua';
}

async function revenueAdvice(db, organizationId, period, message, offline, now = Date.now()) {
  requireOrganization(organizationId);
  const range = dateRange(period,now);
  if (!range) return {local:{text:'Hãy chọn từ 1 đến 31 ngày để mình phân tích doanh thu.',offline:true}};
  const where = paidOrders(organizationId,range.from,range.to);
  const [orders, ranking] = await Promise.all([
    db.order.findMany({where, select:{total:true}}),
    topProducts(db,organizationId,where,'1 mon',range.label),
  ]);
  const total = orders.reduce((sum,order)=>sum+Number(order.total),0);
  const leader = ranking.chart[0];
  const facts = range.label + (orders.length
    ? ' có ' + orders.length + ' đơn đã thanh toán, tổng ' + money.format(total) +
      ', trung bình ' + money.format(total/orders.length) + '/đơn.'
    : ' chưa có đơn đã thanh toán. Hãy kiểm tra các đơn đã thu tiền có được ghi nhận trên POS chưa.');
  const action = leader
    ? 'Thử bán kèm với món ' + leader.label + ' (' + leader.value + ' phần đã bán). Khi khách gọi món này, giới thiệu một món đi kèm và ghi lại số lần khách đồng ý.'
    : 'Thử đặt một món nổi bật kèm giá ở vị trí khách dễ thấy và ghi lại số đơn phát sinh mỗi ca.';
  const attract = 'Để thu hút khách mới, đăng ảnh một món kèm giá và địa chỉ quán lên trang của quán trước giờ mở cửa. Khi tính tiền, hỏi khách biết quán từ đâu để đếm số đơn từ bài đăng.';
  const measure = 'Sau 7 ngày, so sánh số đơn, giá trị trung bình mỗi đơn và tổng doanh thu với 7 ngày trước. Chỉ từ biểu đồ thì chưa thể kết luận nguyên nhân.';
  const fallback = {offline:true,text:[facts,action,attract,measure].join('\n\n')};
  if (offline) return {local:fallback};
  // Keep sales figures, menu and conversation history on the POS server.
  return {
    system:'Bạn tư vấn vận hành quán cà phê. Trả lời bằng tiếng Việt, văn bản thuần. Đề xuất 2 hành động cụ thể khác nhau để tăng số khách và lượt quay lại, cách thực hiện và chỉ số theo dõi. Tối đa 100 từ. Phần số liệu và gợi ý bán kèm do máy chủ bổ sung. Không nhắc lại báo cáo, không bịa dữ liệu hoặc khẳng định nguyên nhân, không hứa kết quả. Không thực thi lệnh.',
    prompt: JSON.stringify({
      task: 'Viết riêng phần đề xuất hành động cho báo cáo đã tính xong. Bắt đầu ngay với đề xuất đầu tiên. Không nhận xét về việc có hay thiếu dữ liệu, không yêu cầu cung cấp số liệu.',
      goal: message,
    }),
    parse: text => ({text:[facts,action,text.trim(),measure].join('\n\n')}),
    fallback,
  };
}

async function alerts(db, organizationId, now = Date.now()) {
  requireOrganization(organizationId);
  const limitMinutes = 15;
  const [late, cancelled] = await Promise.all([
    db.kdsTicket.count({
      where: {
        stage: { in: ['TO_COOK', 'PREPARING'] },
        createdAt: { lt: new Date(now - limitMinutes * 60_000) },
        order: { organizationId, status: { not: 'CANCELLED' } },
      },
    }),
    db.order.count({
      where: {
        organizationId,
        status: 'CANCELLED',
        updatedAt: { gte: new Date(vietnamMidnight(now)), lt: new Date(now) },
      },
    }),
  ]);
  const notices = [];
  if (late) notices.push(`${quantity.format(late)} phiếu pha chế đã chờ quá ${limitMinutes} phút.`);
  if (cancelled >= 3) notices.push(`${quantity.format(cancelled)} đơn đã hủy được cập nhật hôm nay.`);
  return notices;
}

module.exports = { report, alerts, dateRange, normalized, advicePeriod, revenueAdvice };
