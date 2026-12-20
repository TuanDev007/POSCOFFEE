const { namedLookup, lookups, periods, liveQueries } = require('./shopQueries');

const topicDetails = {
  tables: 'Bàn trống và bàn có đơn mở hiện tại.',
  staff: 'Số nhân viên và quản trị viên đang hoạt động.',
  customers: 'Số hồ sơ khách có đơn trong kỳ, trừ khách vãng lai.',
  userActivity: 'Số tài khoản mở ca hoặc tạo đơn trong kỳ, không đo người trực tuyến.',
  menu: 'Số món đang bán và số món theo danh mục.',
  menuPrices: 'Danh sách tên món và giá bán hiện tại, dùng cho tra giá, tư vấn và lập combo.',
  revenue: 'Doanh thu và số đơn đã thanh toán trong kỳ.',
  revenueComparison: 'So sánh doanh thu kỳ đã chọn với kỳ liền trước tương ứng.',
  orders: 'Tổng đơn theo các trạng thái trong kỳ.',
  productRevenue: 'Giá trị dòng món theo sản phẩm, tỷ trọng và số phần. Dùng khi phân tích đóng góp doanh thu.',
  popular: 'Năm món bán chạy nhất theo số lượng đã thanh toán trong kỳ.',
  leastPopular: 'Năm món đang bán có lượng bán thấp nhất, gồm món chưa bán trong kỳ.',
  quantity: 'Tổng số món trong các đơn đã thanh toán trong kỳ.',
};

const topics = [...Object.keys(lookups), ...Object.keys(liveQueries), 'menuPrices'];
const tools = [{
  type: 'function',
  function: {
    name: 'lookup_shop',
    description: 'Đọc dữ liệu đã định nghĩa của quán. Gọi mỗi chỉ số một lần cho mỗi kỳ cần tra. Có thể gọi nhiều chỉ số hoặc nhiều kỳ rồi tổng hợp kết quả.',
    parameters: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          enum: topics,
          description: topics.map(id => id + ' — ' + (topicDetails[id] ?? liveQueries[id].description)).join('\n'),
        },
        period: {
          type: 'string',
          enum: Object.keys(periods),
          description: 'today hôm nay, yesterday hôm qua, week tuần này, lastWeek tuần trước, month tháng này, lastMonth tháng trước, sevenDays 7 ngày gần đây, thirtyDays 30 ngày lịch gần đây gồm hôm nay đến hiện tại, previousThirtyDays lùi kỳ thirtyDays đúng 30 ngày để so sánh cùng giờ. Tra cứu hiện trạng dùng today.',
        },
      },
      required: ['topic', 'period'],
      additionalProperties: false,
    },
  },
}];

async function runTool(db, organizationId, call, message = '', history = [], now = Date.now()) {
  const invalid = { text: 'Yêu cầu tra cứu chưa hợp lệ. Hãy chọn chỉ số và kỳ được hỗ trợ.' };
  const fn = call?.function;
  if (fn?.name !== 'lookup_shop' || typeof fn.arguments !== 'string' || fn.arguments.length > 512) return invalid;
  let input;
  try { input = JSON.parse(fn.arguments); } catch { return invalid; }
  if (!input || Array.isArray(input) || Object.keys(input).length !== 2 ||
    !topics.includes(input.topic) || typeof input.period !== 'string' || !Object.hasOwn(periods, input.period)) return invalid;
  if (input.topic === 'menuPrices' && typeof organizationId === 'string' && organizationId.trim()) {
    const items = await db.product.findMany({
      where: {organizationId,isActive:true,category:{organizationId,isActive:true}},
      select:{name:true,price:true}, orderBy:{name:'asc'}, take:301
    });
    return {text:items.length > 300 ? 'Chỉ hiển thị 300 món đầu.' : 'Giá bán hiện tại (đồng).',
      items:items.slice(0,300).map(({name,price})=>({name,price:Number(price)}))};
  }
  const result = await namedLookup(db, organizationId, input.topic, input.period, message, history, now);
  if (!result) return { text: 'Không có dữ liệu phù hợp cho mục tra cứu này.' };
  return { ...result, text: result.text.slice(0, 8000) };
}

module.exports = { tools, runTool };
