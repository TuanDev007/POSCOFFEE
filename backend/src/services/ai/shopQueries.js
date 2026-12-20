const { report, dateRange, normalized } = require('./reports');
const { check } = require('./settings');
const { discounts, discountTopics } = require('./discounts');
const { operations } = require('./operations');
const { previewProduct } = require('./productDraft');
const { previewAction, actionInstruction } = require('./adminActions');
const liveQueries = { ...discounts, ...operations };

function combine(results) {
  const valid = results.filter(result => result?.text);
  if (valid.length < 2) return valid[0] || null;
  return {text: valid.map(result => result.text).join('\n\n')};
}

function directTopics(q, history, message = q) {
  // Preserve thousands separators in replies such as "100.000 đồng".
  const ids = new Set(discountTopics(message, history));
  if (isUserActivity(q)) ids.add('userActivity');
  for (const [id, tool] of Object.entries(operations)) {
    if (tool.matches.test(q)) ids.add(id);
  }
  return [...ids];
}

function runTopic(id, db, organizationId, message, q, history, now = Date.now()) {
  if (id === 'userActivity') return userActivity(db, organizationId, q, now);
  return liveQueries[id].run(db, organizationId, Object.hasOwn(discounts, id) ? message : q, history);
}

const period = /\b(hom nay|bua nay|hom qua|ngay mai|tuan nay|tuan truoc|thang nay|thang truoc|\d+ ngay(?: qua| gan nhat)?)\b/g;
function isUserActivity(q) {
  return /\b(nguoi dung|tai khoan|users?|nguoi dang (?:online|truc tuyen|su dung|dang nhap))\b/.test(q)
    && /\b(bao nhieu|may|so|luong|tong|thuc te|online|truc tuyen|dang nhap|dang su dung|hoat dong)\b/.test(q);
}

async function userActivity(db, organizationId, q, now) {
  if (/\b(ngay mai|hom kia|nam nay|nam ngoai|nam truoc|thang \d+|ngay \d+|tuan sau|thang sau)\b|\d+\/\d+/.test(q))
    return {text:'Mình có thể đếm tài khoản mở ca hoặc tạo đơn theo hôm nay, hôm qua, tuần này, tuần trước, tháng này, tháng trước hoặc 1–31 ngày gần nhất.'};
  const range = dateRange(q, now);
  if (!range) return {text:'Vui lòng chọn từ 1 đến 31 ngày.'};
  const dated = Boolean(q.match(period));
  const interval = {gte:new Date(range.from),lt:new Date(range.to)};
  // Count each user once across both kinds of activity, including past staff.
  const [groups, used] = await Promise.all([
    db.user.groupBy({by:['role','isActive'],where:{organizationId},_count:true}),
    db.user.count({where:{organizationId, OR:[
      {sessions:{some:{organizationId,...(dated ? {openedAt:interval} : {})}}},
      {orders:{some:{organizationId,...(dated ? {createdAt:interval} : {})}}},
    ]}}),
  ]);
  const count = predicate => groups.reduce((sum,g)=>sum+(predicate(g) ? g._count : 0),0);
  const active = count(g=>g.isActive);
  const total = count(()=>true);
  const admins = count(g=>g.isActive && g.role === 'ADMIN');
  return {text:[
    (dated ? range.label : 'Từ trước đến nay') + ' có ' + used + ' tài khoản đã mở ca hoặc tạo đơn, mỗi tài khoản chỉ tính một lần.',
    'Hiện quán có ' + total + ' tài khoản, ' + active + ' đang bật (' + (active-admins) + ' nhân viên, ' + admins + ' quản trị viên), ' + (total-active) + ' đã tắt.',
    'Hệ thống chưa theo dõi lượt đăng nhập hay số người trực tuyến.',
  ].join('\n')};
}
const ranking = /\b(top|ban chay|goi nhieu|dat nhieu|ua chuong|ban tot nhat|ban nhieu nhat)\b/;
const sales = /\b(doanh thu|doanh so|thu duoc|kiem duoc|ban duoc|bao cao|thong ke|bieu do|don hang|so don|may don|bao nhieu don|hoa don|tien ban|ban bao nhieu|ban may|tong tien|tinh hinh kinh doanh)\b/;

// Keep the pronoun distinct from the sales verb and the table noun during matching.
function routingText(message) {
  return message.normalize('NFC').toLowerCase().replace(/\p{L}+/gu, word =>
    word === 'bạn' ? word : normalized(word));
}

function resolveQuestion(message, history) {
  const text = routingText(message).replace(/[?!.,]/g, ' ').replace(/\s+/g,' ').trim();
  const rest = text.replace(period,'').replace(/\s+/g,' ').trim();
  if (!/^(con |the |vay )?(thi sao|sao|the nao|nua|con|the|vay)?$/.test(rest) || rest === text) return text;
  const prior = history.slice(-8).reverse().find(item => item?.role === 'user' && typeof item.content === 'string');
  if (!prior) return text;
  const subject = routingText(prior.content.slice(0,1500));
  return isUserActivity(subject) || sales.test(subject) || ranking.test(subject) || /\b(don|ly|coc)\b/.test(subject)
    ? subject.replace(period,'') + ' ' + text : text;
}

async function tableSummary(db, organizationId) {
  const tables = await db.table.findMany({
    where: { organizationId, isActive:true, floor:{ organizationId, isActive:true } },
    select: { tableNumber:true, floor:{ select:{ name:true } },
      orders:{ where:{ organizationId, status:{ in:['DRAFT','SENT_TO_KITCHEN','READY'] } }, select:{id:true}, take:1 } },
    orderBy:{ tableNumber:'asc' }
  });
  const empty = tables.filter(t => !t.orders.length);
  const names = empty.map(t => t.floor.name + ' · ' + t.tableNumber);
  return { text: 'Hiện có ' + empty.length + ' bàn trống và ' + (tables.length-empty.length) +
    ' bàn có đơn mở trên tổng số ' + tables.length + ' bàn.' + (names.length ? '\nBàn trống — ' + names.join(', ') : '') };
}

async function shopQuery(db, organizationId, message, history, now = Date.now()) {
  check(typeof organizationId === 'string' && organizationId.trim(), 'Thiếu cơ sở.', 403);
  const q = resolveQuestion(message,history);
  const topics = directTopics(q, history, message);
  if (topics.length) {
    const result = combine(await Promise.all(topics.map(id => runTopic(id, db, organizationId, message, q, history, now))));
    if (result) return result;
  }
  const where = { organizationId, isActive:true };
  const when = dateRange(q, now);
  const dated = Boolean(q.match(period));
  if (/\b(ban trong|ban nao con|ban nao dang|ban co khach|ban dang (?:trong|co khach|phuc vu)|so ban|con ban (?:nao|khong|ko)|may ban|bao nhieu ban|so do ban|ban con trong)\b/.test(q)
    && !/ban duoc|ban bao nhieu|doanh thu/.test(q)) return tableSummary(db,organizationId);
  if (/\b(nhan vien|tai khoan|nguoi dung|quan tri vien)\b/.test(q) && /bao nhieu|may |so luong|tong so/.test(q) && !sales.test(q)) {
    const counts = await db.user.groupBy({ by:['role'], where, _count:true });
    const count = role => counts.find(c => c.role === role)?._count || 0;
    return { text:'Tài khoản đang hoạt động gồm ' + count('EMPLOYEE') + ' nhân viên và ' + count('ADMIN') + ' quản trị viên.' };
  }
  if (/\b(menu|thuc don|mon|san pham|loai nuoc|danh muc)\b/.test(q) && /bao nhieu|may |so luong|tong so/.test(q)
    && !sales.test(q) && !ranking.test(q) && !/da ban|goi|gia |bao nhieu tien|tien mot/.test(q)) {
    const groups = await db.productCategory.findMany({ where, select:{name:true,_count:{select:{products:{where}}}}, orderBy:{name:'asc'} });
    const total = groups.reduce((sum,g)=>sum+g._count.products,0);
    return { text:'Menu đang bán có ' + total + ' món trong ' + groups.length + ' danh mục.\n' +
      groups.map(g=>g.name + ' — ' + g._count.products).join('\n') };
  }
  if (/\b(ngay mai|hom kia|nam nay|nam ngoai|nam truoc|thang \d+|ngay \d+|tuan sau|thang sau)\b|\d+\/\d+/.test(q))
    return {text:'Bạn chọn giúp mình hôm nay, hôm qua, tuần này, tuần trước, tháng này, tháng trước hoặc 1–31 ngày gần nhất nhé.'};
  if (!when) return {text:'Vui lòng chọn từ 1 đến 31 ngày.'};
  const createdAt = {gte:new Date(when.from),lt:new Date(when.to)};
  if (/\b(khach hang|khach da mua|khach mua)\b/.test(q) && /bao nhieu|may |so luong|tong so/.test(q)) {
    const count = await db.customer.count({where:{orders:{some:{organizationId,...(dated ? {createdAt} : {})}}}});
    return {text:(dated ? when.label : 'Từ trước đến nay') + ' có ' + count + ' hồ sơ khách hàng gắn với đơn của quán, không tính khách vãng lai.'};
  }
  if (/\b(don|hoa don)\b/.test(q) && /\b(huy|nhap|chua thanh toan|dang mo|dang pha|san sang|tat ca|tong cong)\b/.test(q)) {
    const groups = await db.order.groupBy({by:['status'],where:{organizationId,...(dated ? {createdAt} : {})},_count:true});
    const labels = {CANCELLED:'đã hủy', DRAFT:'nháp', SENT_TO_KITCHEN:'đã gửi pha chế', READY:'sẵn sàng', PAID:'đã thanh toán'};
    const total = groups.reduce((n,g)=>n+g._count,0);
    const lines = Object.entries(labels).map(([s,label])=>(groups.find(g=>g.status===s)?._count||0)+' đơn '+label);
    return {text:(dated ? when.label : 'Từ trước đến nay') + ' có ' + total + ' đơn được tạo, gồm ' + lines.join(', ') + '.'};
  }
  if (ranking.test(q) || /\bban cham nhat\b/.test(q)) return report(db,organizationId,q,now);
  if (/\b(ly|coc|mon|phan|san pham)\b/.test(q) && /ban duoc|da ban|ban bao nhieu|ban may|duoc goi|da goi|so luong ban/.test(q)) {
    const products = await db.product.findMany({where:{organizationId},select:{id:true,name:true,unitOfMeasure:true}});
    const matched = products.filter(p=>(' '+q+' ').includes(' '+normalized(p.name)+' ')).sort((a,b)=>b.name.length-a.name.length);
    const product = matched[0];
    if (matched.some(item=>!normalized(product.name).includes(normalized(item.name))))
      return {text:'Bạn hỏi từng món để mình tra đúng số lượng nhé.'};
    if (!product && !/^(?:hom nay |hom qua |bua nay |quan |minh |da |shop |quan minh |nay )*(?:ban duoc|da ban|ban bao nhieu|ban may)/.test(q))
      return {text:'Bạn cho mình tên món đúng trong menu để tra số lượng bán nhé.'};
    const cups = /\b(ly|coc)\b/.test(q);
    const unit = product?.unitOfMeasure || (cups ? 'ly' : 'món');
    const filter = !product && cups ? {unitOfMeasure:{in:['ly','cốc'],mode:'insensitive'}} : {};
    const result = await db.orderLine.aggregate({ where:{ order:{organizationId,status:'PAID',createdAt},product:{organizationId,...filter},
      ...(product ? {productId:product.id} : {}) },_sum:{quantity:true} });
    return { text:when.label + ' đã bán ' + (result._sum.quantity||0) + ' ' + unit + (product ? ' ' + product.name : '') +
      ' trong các đơn đã thanh toán.' + (!product && cups ? ' Chỉ tính sản phẩm có đơn vị ly hoặc cốc.' : '') };
  }
  const salesQuestion = /\bbán\s+(?:sao|thế nào|ra sao)\b/iu.test(message.normalize('NFC'));
  if (sales.test(q) || salesQuestion || /\b(ban dc|thu bao nhieu)\b/.test(q)) return report(db,organizationId,q,now);
  return null;
}

// The model selects named reads only. Never accept filters, SQL or tenant IDs from it.
const lookups = {
  tables:'bao nhieu ban trong', staff:'may nhan vien', customers:'bao nhieu khach hang', userActivity:'luong nguoi dung thuc te',
  menu:'bao nhieu mon', revenue:'doanh thu', orders:'tong cong don hang',
  popular:'5 mon ban chay', productRevenue:'top 10 mon theo doanh thu', leastPopular:'5 mon ban cham nhat',
  revenueComparison:'so sanh doanh thu', quantity:'ban duoc bao nhieu mon'
};
const periods = { today:'hom nay', yesterday:'hom qua', week:'tuan nay', lastWeek:'tuan truoc',
  month:'thang nay', lastMonth:'thang truoc', sevenDays:'7 ngay qua', thirtyDays:'30 ngay qua',
  previousThirtyDays:'ky truoc 30 ngay' };

async function namedLookup(db, organizationId, id, range, message, history, now) {
  check(typeof organizationId === 'string' && organizationId.trim(), 'Thiếu cơ sở.', 403);
  if (Object.hasOwn(liveQueries, id)) return runTopic(id, db, organizationId, message, resolveQuestion(message, history), history, now);
  if (Object.hasOwn(lookups, id) && Object.hasOwn(periods, range))
    return shopQuery(db, organizationId, lookups[id] + ' ' + periods[range], [], now);
  return null;
}
const lookupInstruction = [
  actionInstruction,
  'Khi quản trị viên muốn tạo một món mới trong menu, chỉ trả JSON {"newProduct":{"name":"tên đúng như yêu cầu","price":35000}} để lập nháp cho người dùng xác nhận. Giá tính bằng đồng, thiếu giá để null. Không tạo nháp khi hỏi cách làm, sửa món cũ hoặc thêm vào giỏ.',
  'Trò chuyện tự nhiên theo tin nhắn mới nhất. Khi người dùng chào, hỏi thăm hay trò chuyện thông thường, trả lời trực tiếp, không tự nhắc menu, số liệu hay mời xem báo cáo. Phân biệt đại từ “bạn”, động từ “bán” và danh từ “bàn”. Nếu thiếu dấu gây mơ hồ, dựa vào ngữ cảnh hoặc hỏi lại.',
  'Chỉ khi cần đọc dữ liệu quán, ứng dụng sẽ đọc văn bản JSON bạn viết và tự chạy truy vấn đã định nghĩa sẵn. Bạn không cần kết nối trực tiếp hay gọi tool của API. Chưa có dữ liệu trong tin nhắn là bình thường.',
  'Ví dụ người dùng muốn xếp chỗ cho khách mới đến → chỉ viết {"lookups":["tables"],"period":"today"}. Người dùng hỏi món được khách ưa thích tuần này → chỉ viết {"lookups":["popular"],"period":"week"}.',
  'Ưu tiên xác định ý định theo nghĩa của câu nói tiếng Việt kể cả tiếng lóng, gõ tắt, thiếu dấu, từ đồng nghĩa và câu hỏi tiếp nối. Bạn có quyền đọc dữ liệu bằng công cụ.',
  'Nếu câu hỏi liên quan tới tình hình quán, BẮT BUỘC gọi công cụ phù hợp bên dưới dù menu rỗng. Máy chủ sẽ thực hiện truy vấn sau khi nhận JSON. Không yêu cầu người dùng gửi dữ liệu có thể tra.',
  'Khi cần tra cứu, trả duy nhất JSON {"lookups":["coupons","promotions"],"period":"today"} với 1–4 tên phù hợp.',
  'Hãy tra cứu trước khi kết luận thiếu dữ liệu. Câu hỏi tiếp nối dùng chủ đề gần nhất. Không tự đặt số liệu.',
  'Thống kê theo kỳ: revenue tổng tiền bán được, orders trạng thái đơn, popular xếp hạng món theo số bán (khách chuộng, thích, hay gọi đồ gì, xu hướng tiêu thụ), quantity số món bán, customers số khách.',
  'Phân biệt: tables là tình trạng còn chỗ để đón khách, bàn chưa ai ngồi hay đang có khách. floorLayout chỉ là sơ đồ và sức chứa tĩnh. currentSessions chỉ là ca trực của thu ngân, không liên quan tới chỗ ngồi.',
  'Mã nhập khi tính tiền dùng coupons. Nếu muốn chọn mã tiết kiệm nhất dùng bestCoupon. promotions chỉ dành cho chương trình tự động. Chỉ chọn thêm công cụ nếu có yêu cầu riêng.',
  'Kỳ: ' + Object.keys(periods).join(', ') + '. Hiện tại: tables bàn trống, staff số nhân viên, menu số món.',
  'userActivity: số tài khoản hệ thống và số tài khoản đã mở ca hoặc tạo đơn theo kỳ. Không có dữ liệu đăng nhập trực tuyến.',
  ...Object.entries(liveQueries).map(([id, tool]) => id + ' — ' + tool.description),
  'Với câu hỏi thông thường không cần tra cứu, trả lời tự nhiên. Không đủ thông tin thì hỏi rõ phần còn thiếu.'
].join('\n');

async function readAnswer(db, organizationId, text, message = '', history = []) {
  check(typeof organizationId === 'string' && organizationId.trim(), 'Thiếu cơ sở.', 403);
  const raw = text.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi,'');
  if (!raw.startsWith('{') || !/"(?:lookups?|newProduct|adminAction)"\s*:/.test(raw)) return {text};
  const unsupported = {text:'Mình chưa xác định được dữ liệu cần tra. Bạn cho biết chỉ số và khoảng thời gian nhé.'};
  let choice;
  try { choice = JSON.parse(raw); } catch { return unsupported; }
  if (choice.adminAction) return previewAction(db,organizationId,choice.adminAction,false,message);
  if (choice.newProduct) {
    const {name,price} = choice.newProduct;
    if (typeof name !== 'string' || !name.trim() || name.length > 150) return {text:'Bạn muốn đặt tên món mới là gì?'};
    return previewProduct(db,organizationId,{name:name.trim(),price:Number.isSafeInteger(price) && price > 0 ? price : null});
  }
  const names = choice.lookups ?? [choice.lookup];
  const range = choice.period ?? 'today';
  if (!Array.isArray(names) || !names.length || names.length > 4 || typeof range !== 'string' ||
    !Object.hasOwn(periods,range) || names.some(id => typeof id !== 'string' ||
      (!Object.hasOwn(lookups,id) && !Object.hasOwn(liveQueries,id)))) return unsupported;
  const results = await Promise.all([...new Set(names)].map(id =>
    namedLookup(db, organizationId, id, range, message, history)));
  const answer = combine(results);
  return answer ? {...answer,offline:true} : unsupported;
}

module.exports = { shopQuery, lookupInstruction, readAnswer, directTopics, namedLookup, lookups, periods, liveQueries };
