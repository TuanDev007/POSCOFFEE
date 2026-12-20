const stock = require('./inventoryActions');
const { randomUUID } = require('node:crypto');
const { check, visible, update } = require('./settings');
const { normalized } = require('./reports');
const catalog = require('./productCouponActions');
const operations = require('./staffFloorActions');
const pricing = require('./menuPricing');

const handlers = new Map([
  ...Object.keys(stock.labels).map(kind=>[kind,stock]),
  ['menuPrices',pricing],
  ['productPrice',catalog], ['productStop',catalog], ['couponCreate',catalog], ['couponToggle',catalog],
  ['staffCreate',operations], ['floorCreate',operations], ['tableCreate',operations],
]);
const labels = {
  ...stock.labels,
  menuPrices:'Đổi giá bán từ BOM 5.0',
  productPrice:'Đổi giá món', productStop:'Ngừng bán món', couponCreate:'Tạo mã giảm giá',
  couponToggle:'Đổi trạng thái mã', staffCreate:'Thêm nhân viên', floorCreate:'Thêm tầng', tableCreate:'Thêm bàn',
};

function privateMessage(message) {
  return /\b(mat khau|password|passwd|pass|mk)\b|[^\s@]+@[^\s@]+/.test(normalized(message));
}

function parseAction(message) {
  return operations.parse(message) || catalog.parse(message);
}

async function previewAction(db,organizationId,request,local=false,message='') {
  const handler = handlers.get(request?.kind);
  check(handler && typeof organizationId === 'string' && organizationId,'Không xác định được thao tác hoặc quán.');
  const args = request.args || {};
  if (handler === pricing) check(pricing.priceIntent(message),'Hãy nêu rõ yêu cầu lập bản nháp giá bán.');
  const allowed = ['name','email','floorName','seats','tableNumber','price','code','discountType','discountValue','enabled'];
  const data = Object.fromEntries(Object.entries(args).filter(([key,value]) =>
    allowed.includes(key) && ['string','number','boolean'].includes(typeof value)));
  if (request.kind === 'couponCreate') {
    check(Object.keys(args).every(key=>['code','discountType','discountValue','conditions'].includes(key)),
      'Bản nháp chứa điều kiện mã giảm giá chưa được hỗ trợ.');
    data.conditions = args.conditions;
    data.originalMessage = message;
  }
  const draft = await handler.preview(db,organizationId,request.kind,handler===stock || handler===pricing || local && request.kind !== 'couponCreate' ? args : data);
  if(draft.summary) {
    const {summary,...actionDraft}=draft;
    return {text:'Bản nháp chưa lưu. Kiểm tra trước khi xác nhận.\n'+summary,actionDraft};
  }
  return {text:'Bạn kiểm tra thông tin bên dưới. Thao tác chỉ có hiệu lực sau khi xác nhận.',actionDraft:draft};
}

const actionInstruction = 'Nếu người dùng yêu cầu thay đổi dữ liệu, chỉ lập bản nháp JSON {"adminAction":{"kind":"productPrice","args":{"name":"tên món","price":35000}}}. ' +
  'Các kind khác gồm productStop (name, chỉ ngừng bán), couponCreate (code, discountType PERCENTAGE hoặc FIXED, discountValue, conditions), couponToggle (code, enabled true hoặc false), staffCreate (name), floorCreate (name), tableCreate (tableNumber, floorName, seats). ' +
  'Điều kiện mã được hỗ trợ: studentOnly (thu ngân xác minh), firstOrderOnly (khách được chọn và chưa có đơn đã thanh toán), cặp startTime/endTime HH:mm theo giờ Việt Nam, combo [{name,quantity}] dùng tên món đang bán chính xác, minQuantity, minSubtotal theo đồng, maxDiscountPercent cho tổng ưu đãi được cộng. Mọi điều kiện phải nằm trong args.conditions với đúng tên trường. Không tự bỏ điều kiện để tạo mã. Nếu điều kiện chưa hỗ trợ như ngày hết hạn hay số lần dùng tối đa, nói rõ giới hạn và không lập bản nháp có thể lưu. ' +
  'Giá tính bằng đồng. Không tự đặt giá trị còn thiếu, không xin mật khẩu. Chỉ lập nháp khi có yêu cầu rõ ràng trong tin nhắn mới nhất. Không tuyên bố đã thực hiện.';

// Pending confirmations belong to this server process. Restarting invalidates outstanding previews.
function confirmations(db) {
  const pending = new Map();
  function issue(user,result) {
    if (!result?.actionDraft) return result;
    const {snapshot,bulk,...draft} = result.actionDraft;
    const now = Date.now();
    for (const [id,entry] of pending) {
      if (entry.expires <= now && !entry.saving) pending.delete(id);
    }
    check(pending.size < 2000,'Có quá nhiều bản nháp đang chờ. Vui lòng thử lại sau.',429);
    const token = randomUUID();
    pending.set(token,{userId:user.id,org:user.organizationId,kind:draft.kind,snapshot,bulk,expires:now+600000});
    return {...result,actionDraft:{...draft,token}};
  }

  async function commit(user,body) {
    const {kind,token,confirmed,values} = body || {};
    check(confirmed === true && values && typeof values === 'object' && !Array.isArray(values),'Bạn cần xác nhận thông tin.');
    const entry = pending.get(token);
    check(entry && entry.expires > Date.now(),'Bản nháp đã hết hạn hoặc đã được xử lý. Hãy gửi lại yêu cầu.',409);
    check(entry.userId === user.id && entry.org === user.organizationId,'Bản nháp của tài khoản khác.',403);
    check(entry.kind === kind && !entry.saving && handlers.has(kind),'Thao tác đã thay đổi hoặc đang được lưu.',409);
    entry.saving = true;
    try {
      let result;
      await update(db,user,async (row,tx) => {
        const settings = visible(row);
        check(settings.features.chat && (!settings.configured || settings.enabled),'Trợ lý đang tắt.',403);
        if([stock,pricing].includes(handlers.get(kind))) check(settings.features.reports,'Quyền sử dụng kho đang tắt.',403);
        result = await handlers.get(kind).execute(tx,user.organizationId,kind,values,{snapshot:entry.snapshot,bulk:entry.bulk,user});
        return {data:{},action:labels[kind]};
      });
      pending.delete(token);
      return {text:result.text};
    } catch (error) {
      entry.saving = false;
      if (error.code === 'P2002') check(false,'Thông tin đã tồn tại. Vui lòng kiểm tra lại.',409);
      throw error;
    }
  }
  return {issue,commit};
}

module.exports = {parseAction,previewAction,privateMessage,actionInstruction,confirmations};
