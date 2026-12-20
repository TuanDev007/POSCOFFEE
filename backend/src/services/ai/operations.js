const { check } = require('./settings');

const listLimit = 20;
const vietnamTime = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
});
const currency = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const paymentLabels = { CASH: 'Tiền mặt', CARD: 'Thẻ', UPI: 'Thanh toán QR (UPI)' };
const orderLabels = {
  DRAFT: 'Nháp', SENT_TO_KITCHEN: 'Đã gửi pha chế', READY: 'Sẵn sàng',
  PAID: 'Đã thanh toán', CANCELLED: 'Đã hủy',
};
const kitchenLabels = { TO_COOK: 'Chờ pha chế', PREPARING: 'Đang pha chế' };

function listing(title, rows, empty, limit = listLimit) {
  if (!rows.length) return { text: empty };
  const lines = rows.slice(0, limit).map(row => '• ' + row);
  if (rows.length > limit) lines.push('Đang hiển thị ' + limit + ' mục đầu tiên.');
  return { text: [title, ...lines].join('\n') };
}

const operations = {
  paymentMethods: {
    description: 'Các phương thức thanh toán đang bật tại quán',
    matches: /\b(phuong thuc thanh toan|hinh thuc thanh toan|cach thanh toan|chap nhan thanh toan|tra bang the|tra bang tien mat|thanh toan bang gi)\b/,
    async run(db, organizationId) {
      const rows = await db.paymentMethod.findMany({
        where: { organizationId, isEnabled: true }, select: { name: true }, orderBy: { name: 'asc' },
      });
      return listing('Quán đang bật các phương thức thanh toán sau.', rows.map(row => paymentLabels[row.name] ?? row.name),
        'Quán chưa bật phương thức thanh toán nào.');
    },
  },
  floorLayout: {
    description: 'Sơ đồ tầng, tên bàn và số chỗ ngồi của các bàn đang hoạt động',
    matches: /\b(so do ban|so do tang|danh sach tang|danh sach ban|bao nhieu tang|may tang|so cho ngoi|ban nao co .*cho|ban .*may cho|ban .*bao nhieu cho|liet ke .*ban)\b/,
    async run(db, organizationId, question = '') {
      const query = { organizationId, isActive: true };
      const minimum = question.match(/\b(\d{1,3})\s*cho\b/)?.[1];
      if (minimum && /\bban nao\b/.test(question)) {
        const tables = await db.table.findMany({
          where: { ...query, floor: query, seats: { gte: Number(minimum) } }, take: listLimit + 1,
          select: { tableNumber: true, seats: true, floor: { select: { name: true } } }, orderBy: { tableNumber: 'asc' },
        });
        return listing('Bàn có ít nhất ' + minimum + ' chỗ.',
          tables.map(table => table.floor.name + ' · ' + table.tableNumber + ' (' + table.seats + ' chỗ)'),
          'Chưa có bàn đang hoạt động có đủ số chỗ bạn hỏi.');
      }
      const floors = await db.floor.findMany({
        where: query, take: listLimit + 1, orderBy: { name: 'asc' },
        select: {
          name: true,
          tables: {
            where: query, take: listLimit + 1, orderBy: { tableNumber: 'asc' },
            select: { tableNumber: true, seats: true },
          },
        },
      });
      const count = await db.floor.count({ where: query });
      return listing('Sơ đồ quán có ' + count + ' tầng đang hoạt động.', floors.map(floor => {
        const names = floor.tables.slice(0, listLimit).map(table => table.tableNumber + ' (' + table.seats + ' chỗ)');
        if (floor.tables.length > listLimit) names.push('còn bàn khác');
        return floor.name + ' — ' + (names.join(', ') || 'chưa có bàn hoạt động');
      }), 'Quán chưa có tầng đang hoạt động.');
    },
  },
  currentSessions: {
    description: 'Các ca bán hàng hiện đang mở và thời điểm mở ca',
    matches: /\b(ca dang mo|ca hien tai|ca nao dang mo|ca ban hang dang |dang mo ca|ca thu ngan hien tai|ai mo ca|kiem tra ca)\b/,
    async run(db, organizationId) {
      const rows = await db.posSession.findMany({
        where: { organizationId, status: 'OPEN' }, take: listLimit + 1, orderBy: { openedAt: 'desc' },
        select: { openedAt: true, openedBy: { select: { name: true, organizationId: true } } },
      });
      return listing('Các ca đang mở.', rows.map(row => vietnamTime.format(row.openedAt) +
        (row.openedBy.organizationId === organizationId ? ' · ' + row.openedBy.name : '')), 'Hiện chưa có ca nào đang mở.');
    },
  },
  kitchen: {
    description: 'Phiếu đang chờ hoặc đang pha chế tại quầy pha chế',
    matches: /\b(phieu bep|phieu pha che|bep dang|cho pha che|cho che bien|hang doi bep|mon dang pha|don dang pha|dang pha che)\b/,
    async run(db, organizationId) {
      const rows = await db.kdsTicket.findMany({
        where: { stage: { in: ['TO_COOK', 'PREPARING'] }, order: { organizationId, status: { in: ['SENT_TO_KITCHEN', 'READY'] } } },
        take: listLimit + 1, orderBy: { createdAt: 'asc' },
        select: { stage: true, createdAt: true, order: { select: { orderNumber: true } } },
      });
      return listing('Các phiếu chưa hoàn tất tại quầy pha chế.', rows.map(row =>
        row.order.orderNumber + ' · ' + kitchenLabels[row.stage] + ' · ' + vietnamTime.format(row.createdAt)),
      'Quầy pha chế chưa có phiếu chờ hoặc đang pha chế.');
    },
  },
  staffDirectory: {
    description: 'Tên hiển thị và vai trò của nhân viên và quản trị viên đang hoạt động',
    matches: /\b(danh sach (nhan vien|nguoi dung|tai khoan|quan tri vien)|liet ke .*nhan vien|nhan vien nao|nhan vien la ai|quan tri vien la ai|ai la quan tri vien|ten (cac )?nhan vien)\b/,
    async run(db, organizationId, question = '') {
      const role = /\bquan tri vien\b/.test(question) ? 'ADMIN' : undefined;
      const rows = await db.user.findMany({
        where: { organizationId, isActive: true, ...(role ? { role } : {}) },
        take: listLimit + 1, orderBy: { name: 'asc' }, select: { name: true, role: true },
      });
      return listing('Tài khoản đang hoạt động.', rows.map(row =>
        row.name + ' · ' + (row.role === 'ADMIN' ? 'Quản trị viên' : 'Nhân viên')), 'Chưa có tài khoản đang hoạt động phù hợp.');
    },
  },
  categories: {
    description: 'Danh mục menu đang hoạt động và số sản phẩm trong từng danh mục',
    matches: /\b(danh muc|nhom mon|nhom san pham)\b/,
    async run(db, organizationId) {
      const query = { organizationId, isActive: true };
      const categories = await db.productCategory.findMany({
        where: query, take: listLimit + 1, orderBy: { name: 'asc' },
        select: { name: true, _count: { select: { products: { where: query } } } },
      });
      return listing('Danh mục đang hoạt động.', categories.map(row => row.name + ' · ' + row._count.products + ' món'),
        'Menu chưa có danh mục đang hoạt động.');
    },
  },
  recentOrders: {
    description: 'Các đơn gần nhất với mã đơn, trạng thái, giá trị và thời điểm tạo',
    matches: /\b(don|don hang|hoa don)\b.*\b(moi nhat|gan nhat|vua tao|vua dat)\b|\b(moi nhat|gan nhat)\b.*\b(don|hoa don)\b/,
    async run(db, organizationId, question = '') {
      const limit = Math.max(1, Math.min(listLimit, Number(question.match(/\b(\d{1,3}) (?:don|hoa don)\b/)?.[1] ?? 5)));
      const status = /\bda thanh toan\b/.test(question) ? 'PAID' : /\bda huy\b/.test(question) ? 'CANCELLED' : undefined;
      const orders = await db.order.findMany({
        where: { organizationId, ...(status ? { status } : {}) }, take: limit,
        orderBy: [{ createdAt: 'desc' }, { orderNumber: 'desc' }],
        select: { orderNumber: true, total: true, status: true, createdAt: true },
      });
      const qualifier = status ? ' ' + orderLabels[status].toLowerCase() : '';
      return listing('Các đơn' + qualifier + ' gần nhất.', orders.map(row => row.orderNumber + ' · ' +
        orderLabels[row.status] + ' · ' + currency.format(Number(row.total)) + ' · ' + vietnamTime.format(row.createdAt)),
      'Chưa có đơn phù hợp.');
    },
  },
};

for (const operation of Object.values(operations)) {
  const run = operation.run;
  operation.run = async (db, organizationId, question = '') => {
    check(typeof organizationId === 'string' && organizationId.trim(), 'Thiếu cơ sở.', 403);
    if (/\b(hom qua|hom kia|ngay mai|tuan truoc|thang truoc|nam truoc|\d+ ngay truoc)\b/.test(question)) {
      return { text: 'Mục này hỗ trợ tra cứu trạng thái hiện tại hoặc danh sách gần nhất. Chưa hỗ trợ tra cứu lịch sử theo kỳ.' };
    }
    return run(db, organizationId, question);
  };
}

module.exports = { operations };
