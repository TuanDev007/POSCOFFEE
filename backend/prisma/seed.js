/**
 * Cafe POS — Complete Demo Seed
 * Run: npx prisma db seed
 * Tells the story of a busy cafe morning.
 */

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const prisma = new PrismaClient();

/* ─── helpers ─────────────────────────────────────────── */
const today9am = () => {
  const d = new Date();
  d.setHours(9, 0, 0, 0);
  return d;
};
const minsAgo = (n) => new Date(Date.now() - n * 60 * 1000);

const defaultOrgId = '00000000-0000-0000-0000-000000000000';

async function syncCatalog() {
  return prisma.$transaction(async tx => {
    // Serialize concurrent installers for this shop, including their first catalog import.
    await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${defaultOrgId} FOR UPDATE`;
    const where = { organizationId: defaultOrgId };
    const categories = await tx.productCategory.findMany({ where });
    const existing = await tx.product.findMany({ where });
    const normalize = name => name.trim().normalize('NFC').toLocaleLowerCase('vi-VN');

    async function ensureEntry(model, rows, data, aliases) {
      const key = normalize(data.name);
      const names = [key, ...aliases.filter(Boolean).map(normalize)];
      const linked = rows.find(row => row.demoKey === key);
      if (linked) return linked;

      const match = rows.find(row => names.includes(normalize(row.name)));
      if (match) {
        if (!match.demoKey) {
          await model.update({ where: { id: match.id }, data: { demoKey: key } });
          match.demoKey = key;
        }
        return match;
      }
      const created = await model.create({ data: { ...data, organizationId: defaultOrgId, demoKey: key } });
      rows.push(created);
      return created;
    }

    const upsertCategory = (name, color, ...aliases) =>
      ensureEntry(tx.productCategory, categories, { name, color }, aliases);
    const initialCategories = categories.length;
    const initialProducts = existing.length;
    const hotDrinks = await upsertCategory('Đồ uống nóng', '#E53E3E', 'Hot Drinks');
    const coldDrinks = await upsertCategory('Đồ uống lạnh', '#3182CE', 'Cold Drinks');
    const teaMatcha = await upsertCategory('Trà & Matcha', '#0D9488');
    const juices = await upsertCategory('Nước ép & Sinh tố', '#F59E0B', 'Nước ép', 'Juices');
    const snacks = await upsertCategory('Món ăn nhẹ', '#DD6B20', 'Ăn vặt & Bánh', 'Snacks');
    const mains = await upsertCategory('Món chính', '#38A169', 'Mains');
    const desserts = await upsertCategory('Tráng miệng', '#805AD5', 'Desserts');

    /* ── 3. PRODUCTS ───────────────────────────────────── */
    const productDefs = [
      // Đồ uống nóng
      { name: 'Espresso',            categoryId: hotDrinks.id,  price: 28_000, unitOfMeasure: 'tách',  tax: 5, showOnKds: true,  description: 'Cà phê espresso nguyên chất, đậm vị.' },
      { name: 'Cappuccino',          categoryId: hotDrinks.id,  price: 45_000, unitOfMeasure: 'tách',  tax: 5, showOnKds: true,  description: 'Espresso đôi phủ sữa nóng và bọt sữa mịn.' },
      { name: 'Trà sữa Masala',         categoryId: hotDrinks.id,  price: 32_000, unitOfMeasure: 'tách',  tax: 5, showOnKds: true,  description: 'Trà sữa Ấn Độ nấu với gia vị thơm.', legacyName: 'Masala Chai' },
      { name: 'Latte nóng',           categoryId: hotDrinks.id,  price: 45_000, unitOfMeasure: 'tách',  tax: 5, showOnKds: true,  description: 'Cà phê espresso hòa quyện sữa tươi đánh nóng mịn màng, vị dịu nhẹ.', legacyName: 'Hot Latte' },
      { name: 'Macchiato caramel',   categoryId: hotDrinks.id,  price: 52_000, unitOfMeasure: 'tách',  tax: 5, showOnKds: true,  description: 'Espresso thơm nồng cùng sữa nóng đánh bọt và xốt caramel ngọt ngào.', legacyName: 'Caramel Macchiato' },
      { name: 'Sô cô la nóng',       categoryId: hotDrinks.id,  price: 45_000, unitOfMeasure: 'tách',  tax: 5, showOnKds: true,  description: 'Sô-cô-la nóng nguyên chất sánh mịn phủ lớp bọt kem ca cao béo ngậy.', legacyName: 'Hot Chocolate' },
      // Đồ uống lạnh
      { name: 'Cà phê sữa lạnh',         categoryId: coldDrinks.id, price: 45_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Cà phê xay lạnh béo mịn, phủ siro sô cô la.', legacyName: 'Cold Coffee' },
      { name: 'Americano đá',      categoryId: coldDrinks.id, price: 40_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Espresso pha cùng nước lạnh và đá.', legacyName: 'Iced Americano' },
      { name: 'Cà phê sữa đá',       categoryId: coldDrinks.id, price: 32_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Cà phê phin truyền thống đậm đà hòa quyện sữa đặc béo thơm cùng đá lạnh.' },
      { name: 'Bạc xỉu',             categoryId: coldDrinks.id, price: 35_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Nhiều sữa tươi và sữa đặc ngọt dịu điểm chút cà phê thơm nhẹ dễ uống.' },
      { name: 'Cà phê muối',         categoryId: coldDrinks.id, price: 42_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Cà phê đậm vị phủ lớp kem muối biển béo mặn hài hòa, hậu vị kéo dài.' },
      { name: 'Cà phê ủ lạnh cam sả',    categoryId: coldDrinks.id, price: 55_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Cà phê ủ lạnh 18 giờ thanh mát kết hợp hương cam vàng và sả thơm dịu.', legacyName: 'Cold Brew Cam Sả' },
      // Trà & Matcha
      { name: 'Trà đào cam sả',      categoryId: teaMatcha.id,  price: 45_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Trà đen ủ lạnh thanh mát cùng đào miếng giòn ngọt, cam tươi và hương sả.' },
      { name: 'Trà vải hoa hồng',    categoryId: teaMatcha.id,  price: 48_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Trà ô long dịu nhẹ kết hợp vải thiều mọng nước và hương hoa thanh mát.' },
      { name: 'Latte matcha',        categoryId: teaMatcha.id,  price: 52_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Bột matcha Nhật Bản nguyên chất đánh mịn cùng sữa tươi và đá viên.', legacyName: 'Matcha Latte' },
      { name: 'Trà sữa trân châu',   categoryId: teaMatcha.id,  price: 45_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Hồng trà đậm vị pha sữa béo thơm kèm trân châu đường đen dẻo dai.' },
      // Nước ép & Sinh tố
      { name: 'Lassi xoài',         categoryId: juices.id,     price: 45_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Sữa chua xay với xoài chín tươi.', legacyName: 'Mango Lassi' },
      { name: 'Nước ép cam tươi',    categoryId: juices.id,     price: 40_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Cam vàng vắt tươi nguyên chất mỗi ngày, giàu vitamin C mát lành.' },
      { name: 'Sinh tố bơ',          categoryId: juices.id,     price: 48_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Bơ sáp dẻo mịn xay cùng sữa tươi và sữa đặc béo ngậy tự nhiên.' },
      { name: 'Sinh tố dâu tây',     categoryId: juices.id,     price: 50_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Dâu tây tươi xay nhuyễn cùng sữa chua mát lạnh, chua ngọt hài hòa.' },
      // Món ăn nhẹ
      { name: 'Sandwich rau củ',        categoryId: snacks.id,     price: 39_000, unitOfMeasure: 'cái',  tax: 5, showOnKds: true,  description: 'Bánh mì nướng kẹp rau củ và sốt bạc hà.', legacyName: 'Veg Sandwich' },
      { name: 'Bánh mì nướng phô mai',        categoryId: snacks.id,     price: 35_000, unitOfMeasure: 'cái',  tax: 5, showOnKds: true,  description: 'Bánh mì nướng giòn phủ phô mai cheddar tan chảy và rau thơm.', legacyName: 'Cheese Toast' },
      { name: 'Bánh sừng bò bơ',    categoryId: snacks.id,     price: 38_000, unitOfMeasure: 'miếng', tax: 5, showOnKds: true,  description: 'Bánh sừng bò nướng vàng giòn ngàn lớp thơm lừng bơ Pháp.', legacyName: 'Butter Croissant' },
      { name: 'Khoai tây chiên',     categoryId: snacks.id,     price: 35_000, unitOfMeasure: 'phần',  tax: 5, showOnKds: true,  description: 'Khoai tây chiên giòn rụm bên ngoài, mềm bùi bên trong kèm tương ớt và mayo.' },
      { name: 'Gà rán popcorn',      categoryId: snacks.id,     price: 49_000, unitOfMeasure: 'phần',  tax: 5, showOnKds: true,  description: 'Ức gà cắt viên chiên giòn tẩm gia vị vừa miệng, chấm xốt cay ngọt.' },
      // Món chính
      { name: 'Mì Ý phô mai paneer',        categoryId: mains.id,      price: 68_000, unitOfMeasure: 'đĩa',   tax: 5, showOnKds: true,  description: 'Mì penne sốt cà chua kem gia vị, ăn kèm phô mai paneer.', legacyName: 'Paneer Pasta' },
      { name: 'Sandwich nhiều tầng',       categoryId: mains.id,      price: 58_000, unitOfMeasure: 'cái',  tax: 5, showOnKds: true,  description: 'Sandwich nhiều tầng kẹp rau củ, phô mai và sốt của quán.', legacyName: 'Club Sandwich' },
      { name: 'Mì Ý sốt bò bằm', categoryId: mains.id,      price: 75_000, unitOfMeasure: 'đĩa',   tax: 5, showOnKds: true,  description: 'Mì Ý sợi dai trộn xốt thịt bò bằm cà chua hầm chậm và phô mai Parmesan.', legacyName: 'Spaghetti Bolognese' },
      // Tráng miệng
      { name: 'Bánh sô cô la',      categoryId: desserts.id,   price: 48_000, unitOfMeasure: 'lát', tax: 5, showOnKds: true,  description: 'Bánh sô cô la mềm ẩm, đậm vị.', legacyName: 'Chocolate Cake' },
      { name: 'Bánh sữa Gulab Jamun',         categoryId: desserts.id,   price: 30_000, unitOfMeasure: 'đĩa',   tax: 5, showOnKds: true,  description: 'Bánh sữa mềm dùng ấm, ngâm siro bạch đậu khấu.', legacyName: 'Gulab Jamun' },
      { name: 'Tiramisu',            categoryId: desserts.id,   price: 55_000, unitOfMeasure: 'miếng', tax: 5, showOnKds: true,  description: 'Bánh tiramisu mềm mịn thấm đẫm cà phê espresso, kem mascarpone và ca cao.' },
      { name: 'Bánh phô mai quả mọng',    categoryId: desserts.id,   price: 52_000, unitOfMeasure: 'miếng', tax: 5, showOnKds: true,  description: 'Bánh phô mai lạnh mịn béo phủ lớp mứt quả mọng chua ngọt thanh mát.', legacyName: 'Berry Cheesecake' },
    ];

    const products = {};
    for (const { legacyName, ...def } of productDefs) {
      products[def.name] = await ensureEntry(tx.product, existing, def, [legacyName]);
    }
    console.log(`Đã thêm ${categories.length - initialCategories} danh mục và ${existing.length - initialProducts} món.`);
    return products;
  }, { timeout: 30000 });
}

async function main() {
  console.log('🌱 Đang tạo dữ liệu mẫu cho quán…');



  // Create default organization
  const defaultOrg = await prisma.organization.upsert({
    where: { id: defaultOrgId },
    update: { name: 'Quán cà phê mẫu' },
    create: { id: defaultOrgId, name: 'Quán cà phê mẫu' },
  });

  /* ── 1. USERS ──────────────────────────────────────── */
  const adminPw = await bcrypt.hash('Admin@123', 12);
  const empPw1  = await bcrypt.hash('Rahul@123', 12);
  const empPw2  = await bcrypt.hash('Priya@123', 12);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@cafe.com' },
    update: { organizationId: defaultOrgId },
    create: { name: 'Quản trị viên', email: 'admin@cafe.com', password: adminPw, role: 'ADMIN', organizationId: defaultOrgId },
  });
  const rahul = await prisma.user.upsert({
    where: { email: 'rahul@cafe.com' },
    update: { organizationId: defaultOrgId },
    create: { name: 'Rahul Sharma', email: 'rahul@cafe.com', password: empPw1, role: 'EMPLOYEE', organizationId: defaultOrgId },
  });
  const priya = await prisma.user.upsert({
    where: { email: 'priya@cafe.com' },
    update: { organizationId: defaultOrgId },
    create: { name: 'Priya Patel', email: 'priya@cafe.com', password: empPw2, role: 'EMPLOYEE', organizationId: defaultOrgId },
  });
  console.log('  ✅ Đã tạo tài khoản');

  const products = await syncCatalog();

  /* ── 4. PAYMENT METHODS ────────────────────────────── */
  const pmDefs = [
    { name: 'CASH', isEnabled: true },
    { name: 'CARD', isEnabled: true },
  ];
  for (const pm of pmDefs) {
    const exists = await prisma.paymentMethod.findFirst({ where: { name: pm.name, organizationId: defaultOrgId } });
    if (!exists) {
      await prisma.paymentMethod.create({ data: { ...pm, organizationId: defaultOrgId } });
    }
  }
  console.log('  ✅ Đã tạo phương thức thanh toán');

  /* ── 5. FLOORS & TABLES ────────────────────────────── */
  let groundFloor = await prisma.floor.findFirst({ where: { name: 'Tầng trệt', organizationId: defaultOrgId } });
  if (!groundFloor) groundFloor = await prisma.floor.create({ data: { name: 'Tầng trệt', organizationId: defaultOrgId } });

  let rooftop = await prisma.floor.findFirst({ where: { name: 'Sân thượng', organizationId: defaultOrgId } });
  if (!rooftop) rooftop = await prisma.floor.create({ data: { name: 'Sân thượng', organizationId: defaultOrgId } });

  const tablesDef = [
    { tableNumber: 'T1', seats: 2, floorId: groundFloor.id },
    { tableNumber: 'T2', seats: 4, floorId: groundFloor.id },
    { tableNumber: 'T3', seats: 4, floorId: groundFloor.id },
    { tableNumber: 'T4', seats: 6, floorId: groundFloor.id },
    { tableNumber: 'T5', seats: 2, floorId: groundFloor.id },
    { tableNumber: 'R1', seats: 4, floorId: rooftop.id    },
    { tableNumber: 'R2', seats: 4, floorId: rooftop.id    },
    { tableNumber: 'R3', seats: 6, floorId: rooftop.id    },
  ];

  const tables = {};
  for (const def of tablesDef) {
    let t = await prisma.table.findFirst({ where: { tableNumber: def.tableNumber, organizationId: defaultOrgId } });
    if (!t) t = await prisma.table.create({ data: { ...def, isActive: true, organizationId: defaultOrgId } });
    tables[t.tableNumber] = t;
  }
  console.log('  ✅ Đã tạo các tầng và bàn');

  /* ── 6. COUPONS ────────────────────────────────────── */
  await prisma.coupon.upsert({
    where: { organizationId_code: { organizationId: defaultOrgId, code: 'WELCOME20' } },
    update: {},
    create: { code: 'WELCOME20', discountType: 'PERCENTAGE', discountValue: 20, isActive: true, organizationId: defaultOrgId },
  });
  await prisma.coupon.upsert({
    where: { organizationId_code: { organizationId: defaultOrgId, code: 'SAVE50' } },
    update: {},
    create: { code: 'SAVE50', discountType: 'FIXED', discountValue: 15_000, isActive: true, organizationId: defaultOrgId },
  });
  await prisma.coupon.upsert({
    where: { organizationId_code: { organizationId: defaultOrgId, code: 'FLAT10' } },
    update: {},
    create: { code: 'FLAT10', discountType: 'PERCENTAGE', discountValue: 10, isActive: true, organizationId: defaultOrgId },
  });
  console.log('  ✅ Đã tạo mã giảm giá (WELCOME20, SAVE50, FLAT10)');

  /* ── 7. PROMOTION ──────────────────────────────────── */
  const existingPromo = await prisma.promotion.findFirst({ where: { name: 'Ưu đãi giờ vàng', organizationId: defaultOrgId } });
  if (!existingPromo) {
    await prisma.promotion.create({
      data: {
        name: 'Ưu đãi giờ vàng',
        discountType: 'PERCENTAGE',
        discountValue: 5,
        applyTo: 'ORDER',
        minOrderAmount: 90_000,
        isActive: true,
        organizationId: defaultOrgId,
      },
    });
  }
  console.log('  ✅ Đã tạo ưu đãi giảm 5% cho đơn từ 90.000 ₫');

  /* ── 8. OPEN POS SESSION ───────────────────────────── */
  // Close any stale open sessions first
  await prisma.posSession.updateMany({
    where: { status: 'OPEN', organizationId: defaultOrgId },
    data: { status: 'CLOSED', closedAt: new Date() },
  });

  const session = await prisma.posSession.create({
    data: {
      openedById: rahul.id,
      status: 'OPEN',
      openedAt: today9am(),
      organizationId: defaultOrgId,
    },
  });
  console.log('  ✅ Rahul đã mở ca lúc 9 giờ sáng nay');

  /* ── pre-clean: delete any existing seeded orders ──── */
  const seedOrderNums = ['ORD-001','ORD-002','ORD-003','ORD-004','ORD-005','ORD-006','ORD-007','ORD-008'];
  await prisma.order.deleteMany({ where: { orderNumber: { in: seedOrderNums }, organizationId: defaultOrgId } });

  /* ── helper: build order total ────────────────────── */
  const buildOrder = (lines) => {
    const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
    const taxAmount = subtotal * 0.05;
    const total = subtotal + taxAmount;
    return { subtotal, taxAmount, total };
  };

  /* ── 9. ORDERS ─────────────────────────────────────── */

  // ORD-001: PAID — Cash — Table T1
  {
    const lines = [
      { productId: products['Cappuccino'].id,    quantity: 2, unitPrice: Number(products['Cappuccino'].price) },
      { productId: products['Sandwich rau củ'].id,  quantity: 2, unitPrice: Number(products['Sandwich rau củ'].price) },
    ];
    const { subtotal, taxAmount, total } = buildOrder(lines);
    const order = await prisma.order.create({
      data: {
        orderNumber: 'ORD-001',
        sessionId: session.id,
        createdById: rahul.id,
        tableId: tables['T1'].id,
        status: 'PAID',
        subtotal, taxAmount, discountAmount: 0, total,
        paymentMethod: 'CASH',
        createdAt: minsAgo(95),
        organizationId: defaultOrgId,
        lines: { create: lines.map(l => ({ ...l, lineTotal: l.unitPrice * l.quantity })) },
      },
    });
    await prisma.table.update({ where: { id: tables['T1'].id }, data: { currentOrderId: null } });
  }

  // ORD-002: PAID — CARD — Table T2 — with WELCOME20 coupon
  {
    const lines = [
      { productId: products['Cà phê sữa lạnh'].id,   quantity: 2, unitPrice: Number(products['Cà phê sữa lạnh'].price) },
      { productId: products['Mì Ý phô mai paneer'].id,  quantity: 1, unitPrice: Number(products['Mì Ý phô mai paneer'].price) },
      { productId: products['Bánh sô cô la'].id,quantity: 1, unitPrice: Number(products['Bánh sô cô la'].price) },
    ];
    const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
    const discountAmount = subtotal * 0.20; // WELCOME20 = 20%
    const afterDiscount = subtotal - discountAmount;
    const taxAmount = afterDiscount * 0.05;
    const total = afterDiscount + taxAmount;
    await prisma.order.create({
      data: {
        orderNumber: 'ORD-002',
        sessionId: session.id,
        createdById: priya.id,
        tableId: tables['T2'].id,
        status: 'PAID',
        subtotal, taxAmount, discountAmount, total,
        paymentMethod: 'CARD',
        couponCode: 'WELCOME20',
        createdAt: minsAgo(75),
        organizationId: defaultOrgId,
        lines: { create: lines.map(l => ({ ...l, lineTotal: l.unitPrice * l.quantity })) },
      },
    });
    await prisma.table.update({ where: { id: tables['T2'].id }, data: { currentOrderId: null } });
  }

  // ORD-003: PAID — CARD — Table R1
  {
    const lines = [
      { productId: products['Espresso'].id,      quantity: 3, unitPrice: Number(products['Espresso'].price) },
      { productId: products['Bánh mì nướng phô mai'].id,  quantity: 3, unitPrice: Number(products['Bánh mì nướng phô mai'].price) },
    ];
    const { subtotal, taxAmount, total } = buildOrder(lines);
    await prisma.order.create({
      data: {
        orderNumber: 'ORD-003',
        sessionId: session.id,
        createdById: rahul.id,
        tableId: tables['R1'].id,
        status: 'PAID',
        subtotal, taxAmount, discountAmount: 0, total,
        paymentMethod: 'CARD',
        paymentReference: 'TXN-4829301',
        createdAt: minsAgo(55),
        organizationId: defaultOrgId,
        lines: { create: lines.map(l => ({ ...l, lineTotal: l.unitPrice * l.quantity })) },
      },
    });
  }

  // ORD-004: PAID — CASH — Takeaway (no table) — with SAVE50 coupon
  {
    const lines = [
      { productId: products['Sandwich nhiều tầng'].id, quantity: 1, unitPrice: Number(products['Sandwich nhiều tầng'].price) },
      { productId: products['Lassi xoài'].id,   quantity: 2, unitPrice: Number(products['Lassi xoài'].price) },
    ];
    const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
    const discountAmount = 15_000; // SAVE50
    const afterDiscount = subtotal - discountAmount;
    const taxAmount = afterDiscount * 0.05;
    const total = afterDiscount + taxAmount;
    await prisma.order.create({
      data: {
        orderNumber: 'ORD-004',
        sessionId: session.id,
        createdById: priya.id,
        status: 'PAID',
        subtotal, taxAmount, discountAmount, total,
        paymentMethod: 'CASH',
        couponCode: 'SAVE50',
        createdAt: minsAgo(40),
        organizationId: defaultOrgId,
        lines: { create: lines.map(l => ({ ...l, lineTotal: l.unitPrice * l.quantity })) },
      },
    });
  }
  console.log('  ✅ Đã tạo 4 đơn đã thanh toán');

  // ORD-005: SENT_TO_KITCHEN — Table T3 (shows on KDS)
  {
    const lines = [
      { productId: products['Trà sữa Masala'].id,   quantity: 2, unitPrice: Number(products['Trà sữa Masala'].price) },
      { productId: products['Mì Ý phô mai paneer'].id,  quantity: 1, unitPrice: Number(products['Mì Ý phô mai paneer'].price) },
      { productId: products['Bánh sữa Gulab Jamun'].id,   quantity: 2, unitPrice: Number(products['Bánh sữa Gulab Jamun'].price) },
    ];
    const { subtotal, taxAmount, total } = buildOrder(lines);
    const order = await prisma.order.create({
      data: {
        orderNumber: 'ORD-005',
        sessionId: session.id,
        createdById: rahul.id,
        tableId: tables['T3'].id,
        status: 'SENT_TO_KITCHEN',
        subtotal, taxAmount, discountAmount: 0, total,
        createdAt: minsAgo(12),
        organizationId: defaultOrgId,
        lines: {
          create: lines.map(l => ({
            ...l,
            lineTotal: l.unitPrice * l.quantity,
            kdsStatus: 'PENDING',
          })),
        },
      },
      include: { lines: true, table: true },
    });
    await prisma.table.update({ where: { id: tables['T3'].id }, data: { currentOrderId: order.id } });

    // Create KDS ticket in PREPARING stage (to show action already in progress)
    await prisma.kdsTicket.create({
      data: {
        orderId: order.id,
        stage: 'PREPARING',
        createdAt: minsAgo(10),
      },
    });
  }

  // ORD-006: SENT_TO_KITCHEN — Table R2 (shows on KDS — URGENT, 18 min old)
  {
    const lines = [
      { productId: products['Cà phê sữa lạnh'].id,     quantity: 1, unitPrice: Number(products['Cà phê sữa lạnh'].price) },
      { productId: products['Sandwich nhiều tầng'].id,   quantity: 2, unitPrice: Number(products['Sandwich nhiều tầng'].price) },
      { productId: products['Bánh sô cô la'].id,  quantity: 1, unitPrice: Number(products['Bánh sô cô la'].price) },
    ];
    const { subtotal, taxAmount, total } = buildOrder(lines);
    const order = await prisma.order.create({
      data: {
        orderNumber: 'ORD-006',
        sessionId: session.id,
        createdById: priya.id,
        tableId: tables['R2'].id,
        status: 'SENT_TO_KITCHEN',
        subtotal, taxAmount, discountAmount: 0, total,
        createdAt: minsAgo(18),
        organizationId: defaultOrgId,
        lines: {
          create: lines.map(l => ({
            ...l,
            lineTotal: l.unitPrice * l.quantity,
            kdsStatus: 'PENDING',
          })),
        },
      },
      include: { lines: true, table: true },
    });
    await prisma.table.update({ where: { id: tables['R2'].id }, data: { currentOrderId: order.id } });

    // KDS ticket still TO_COOK (urgent — shows pulsing red border)
    await prisma.kdsTicket.create({
      data: {
        orderId: order.id,
        stage: 'TO_COOK',
        createdAt: minsAgo(18),
      },
    });
  }
  console.log('  ✅ Đã tạo 2 đơn gửi bếp');

  // ORD-007: DRAFT — Table T4
  {
    const lines = [
      { productId: products['Americano đá'].id, quantity: 2, unitPrice: Number(products['Americano đá'].price) },
      { productId: products['Sandwich rau củ'].id,   quantity: 1, unitPrice: Number(products['Sandwich rau củ'].price) },
    ];
    const { subtotal, taxAmount, total } = buildOrder(lines);
    const order = await prisma.order.create({
      data: {
        orderNumber: 'ORD-007',
        sessionId: session.id,
        createdById: rahul.id,
        tableId: tables['T4'].id,
        status: 'DRAFT',
        subtotal, taxAmount, discountAmount: 0, total,
        createdAt: minsAgo(5),
        organizationId: defaultOrgId,
        lines: { create: lines.map(l => ({ ...l, lineTotal: l.unitPrice * l.quantity })) },
      },
    });
    await prisma.table.update({ where: { id: tables['T4'].id }, data: { currentOrderId: order.id } });
  }
  console.log('  ✅ Đã tạo 1 đơn nháp tại bàn T4');

  // ORD-008: CANCELLED — Table T5
  {
    const lines = [
      { productId: products['Cappuccino'].id, quantity: 1, unitPrice: Number(products['Cappuccino'].price) },
    ];
    const { subtotal, taxAmount, total } = buildOrder(lines);
    await prisma.order.create({
      data: {
        orderNumber: 'ORD-008',
        sessionId: session.id,
        createdById: priya.id,
        tableId: tables['T5'].id,
        status: 'CANCELLED',
        subtotal, taxAmount, discountAmount: 0, total,
        createdAt: minsAgo(30),
        organizationId: defaultOrgId,
        lines: { create: lines.map(l => ({ ...l, lineTotal: l.unitPrice * l.quantity })) },
      },
    });
  }
  console.log('  ✅ Đã tạo 1 đơn đã hủy');

  /* ── 10. Session totals snapshot ───────────────────── */
  const paidOrders = await prisma.order.findMany({
    where: { sessionId: session.id, status: 'PAID', organizationId: defaultOrgId },
  });
  const sessionRevenue = paidOrders.reduce((s, o) => s + parseFloat(o.total), 0);
  await prisma.posSession.update({
    where: { id: session.id },
    data: { totalOrders: paidOrders.length, totalRevenue: sessionRevenue },
  });

  console.log('\n🎉 Đã tạo xong dữ liệu mẫu.');
  console.log(`   👤 Tài khoản:       3 (1 quản trị viên, 2 nhân viên)`);
  console.log(`   🏷️  Danh mục:  7`);
  console.log(`   🛍️  Món:    32`);
  console.log(`   🪑 Bàn:      8 (2 tầng)`);
  console.log(`   🎫 Mã giảm giá:     3`);
  console.log(`   📋 Đơn hàng:      8 (4 đã thanh toán, 2 đã gửi bếp, 1 nháp, 1 đã hủy)`);
  console.log(`   💰 Doanh thu:     ${sessionRevenue.toLocaleString('vi-VN')} ₫`);
  console.log(`\n   🔑 Đăng nhập: admin@cafe.com / Admin@123`);
}

async function setup() {
  const existingShop = await prisma.organization.findUnique({ where: { id: defaultOrgId } });
  if (existingShop && await prisma.user.count({ where: { organizationId: defaultOrgId } })) {
    return syncCatalog();
  }
  return main();
}

(process.argv.includes('--setup') ? setup() : main())
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
