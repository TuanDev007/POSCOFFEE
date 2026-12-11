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

async function main() {
  console.log('🌱 Seeding Cafe POS demo data…');

  const defaultOrgId = '00000000-0000-0000-0000-000000000000';

  // Create default organization
  const defaultOrg = await prisma.organization.upsert({
    where: { id: defaultOrgId },
    update: { name: 'Default Cafe' },
    create: { id: defaultOrgId, name: 'Default Cafe' },
  });

  /* ── 1. USERS ──────────────────────────────────────── */
  const adminPw = await bcrypt.hash('Admin@123', 12);
  const empPw1  = await bcrypt.hash('Rahul@123', 12);
  const empPw2  = await bcrypt.hash('Priya@123', 12);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@cafe.com' },
    update: { organizationId: defaultOrgId },
    create: { name: 'Admin User', email: 'admin@cafe.com', password: adminPw, role: 'ADMIN', organizationId: defaultOrgId },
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
  console.log('  ✅ Users created');

  /* ── 2. CATEGORIES ─────────────────────────────────── */
  const upsertCategory = async (name, color, legacyName) => {
    const existingNew = await prisma.productCategory.findFirst({ where: { organizationId: defaultOrgId, name } });
    if (existingNew) {
      return prisma.productCategory.update({ where: { id: existingNew.id }, data: { color } });
    }
    if (legacyName) {
      const existingLegacy = await prisma.productCategory.findFirst({ where: { organizationId: defaultOrgId, name: legacyName } });
      if (existingLegacy) {
        return prisma.productCategory.update({ where: { id: existingLegacy.id }, data: { name, color } });
      }
    }
    return prisma.productCategory.create({ data: { name, color, organizationId: defaultOrgId } });
  };

  const hotDrinks = await upsertCategory('Đồ uống nóng', '#E53E3E', 'Hot Drinks');
  const coldDrinks = await upsertCategory('Đồ uống lạnh', '#3182CE', 'Cold Drinks');
  const teaMatcha = await upsertCategory('Trà & Matcha', '#0D9488');
  const juices = await upsertCategory('Nước ép & Sinh tố', '#F59E0B');
  const snacks = await upsertCategory('Ăn vặt & Bánh', '#DD6B20', 'Snacks');
  const mains = await upsertCategory('Món chính', '#38A169', 'Mains');
  const desserts = await upsertCategory('Tráng miệng', '#805AD5', 'Desserts');
  console.log('  ✅ Categories created (7)');

  /* ── 3. PRODUCTS ───────────────────────────────────── */
  const productDefs = [
    // Đồ uống nóng
    { name: 'Espresso',            categoryId: hotDrinks.id,  price: 28_000, unitOfMeasure: 'tách',  tax: 5, showOnKds: true,  description: 'Cà phê espresso nguyên chất đậm đặc, hương thơm nồng nàn và lớp crema mịn.' },
    { name: 'Cappuccino',          categoryId: hotDrinks.id,  price: 45_000, unitOfMeasure: 'tách',  tax: 5, showOnKds: true,  description: 'Espresso hai shot kết hợp sữa tươi đánh bọt mịn béo ngậy chuẩn Ý.' },
    { name: 'Masala Chai',         categoryId: hotDrinks.id,  price: 32_000, unitOfMeasure: 'tách',  tax: 5, showOnKds: true,  description: 'Trà đen nấu cùng sữa tươi và các loại gia vị thảo mộc Ấn Độ ấm nồng.' },
    { name: 'Hot Latte',           categoryId: hotDrinks.id,  price: 45_000, unitOfMeasure: 'tách',  tax: 5, showOnKds: true,  description: 'Cà phê espresso hòa quyện sữa tươi đánh nóng mịn màng, vị dịu nhẹ.' },
    { name: 'Caramel Macchiato',   categoryId: hotDrinks.id,  price: 52_000, unitOfMeasure: 'tách',  tax: 5, showOnKds: true,  description: 'Espresso thơm nồng cùng sữa nóng đánh bọt và xốt caramel ngọt ngào.' },
    { name: 'Hot Chocolate',       categoryId: hotDrinks.id,  price: 45_000, unitOfMeasure: 'tách',  tax: 5, showOnKds: true,  description: 'Sô-cô-la nóng nguyên chất sánh mịn phủ lớp bọt kem ca cao béo ngậy.' },
    // Đồ uống lạnh
    { name: 'Cold Coffee',         categoryId: coldDrinks.id, price: 45_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Cà phê xay lạnh sánh mịn, mát lạnh, phủ xốt sô-cô-la thơm béo.' },
    { name: 'Iced Americano',      categoryId: coldDrinks.id, price: 40_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Espresso pha cùng nước lọc và đá viên, vị thanh mát sảng khoái.' },
    { name: 'Cà phê sữa đá',       categoryId: coldDrinks.id, price: 32_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Cà phê phin truyền thống đậm đà hòa quyện sữa đặc béo thơm cùng đá lạnh.' },
    { name: 'Bạc xỉu',             categoryId: coldDrinks.id, price: 35_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Nhiều sữa tươi và sữa đặc ngọt dịu điểm chút cà phê thơm nhẹ dễ uống.' },
    { name: 'Cà phê muối',         categoryId: coldDrinks.id, price: 42_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Cà phê đậm vị phủ lớp kem muối biển béo mặn hài hòa, hậu vị kéo dài.' },
    { name: 'Cold Brew Cam Sả',    categoryId: coldDrinks.id, price: 55_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Cà phê ủ lạnh 18 giờ thanh mát kết hợp hương cam vàng và sả thơm dịu.' },
    // Trà & Matcha
    { name: 'Trà đào cam sả',      categoryId: teaMatcha.id,  price: 45_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Trà đen ủ lạnh thanh mát cùng đào miếng giòn ngọt, cam tươi và hương sả.' },
    { name: 'Trà vải hoa hồng',    categoryId: teaMatcha.id,  price: 48_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Trà ô long dịu nhẹ kết hợp vải thiều mọng nước và hương hoa thanh mát.' },
    { name: 'Matcha Latte',        categoryId: teaMatcha.id,  price: 52_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Bột matcha Nhật Bản nguyên chất đánh mịn cùng sữa tươi và đá viên.' },
    { name: 'Trà sữa trân châu',   categoryId: teaMatcha.id,  price: 45_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Hồng trà đậm vị pha sữa béo thơm kèm trân châu đường đen dẻo dai.' },
    // Nước ép & Sinh tố
    { name: 'Mango Lassi',         categoryId: juices.id,     price: 45_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: false, description: 'Sữa chua xay cùng xoài chín ngọt thanh, mịn màng và giải nhiệt.' },
    { name: 'Nước ép cam tươi',    categoryId: juices.id,     price: 40_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: false, description: 'Cam vàng vắt tươi nguyên chất mỗi ngày, giàu vitamin C mát lành.' },
    { name: 'Sinh tố bơ',          categoryId: juices.id,     price: 48_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Bơ sáp dẻo mịn xay cùng sữa tươi và sữa đặc béo ngậy tự nhiên.' },
    { name: 'Sinh tố dâu tây',     categoryId: juices.id,     price: 50_000, unitOfMeasure: 'ly',    tax: 5, showOnKds: true,  description: 'Dâu tây tươi xay nhuyễn cùng sữa chua mát lạnh, chua ngọt hài hòa.' },
    // Ăn vặt & Bánh
    { name: 'Veg Sandwich',        categoryId: snacks.id,     price: 39_000, unitOfMeasure: 'phần',  tax: 5, showOnKds: true,  description: 'Bánh mì nướng kẹp rau củ tươi giòn và xốt thảo mộc thanh nhẹ.' },
    { name: 'Cheese Toast',        categoryId: snacks.id,     price: 35_000, unitOfMeasure: 'phần',  tax: 5, showOnKds: true,  description: 'Bánh mì nướng giòn rụm phủ phô mai cheddar tan chảy và lá thơm.' },
    { name: 'Butter Croissant',    categoryId: snacks.id,     price: 38_000, unitOfMeasure: 'miếng', tax: 5, showOnKds: true,  description: 'Bánh sừng bò nướng vàng giòn ngàn lớp thơm lừng bơ Pháp.' },
    { name: 'Khoai tây chiên',     categoryId: snacks.id,     price: 35_000, unitOfMeasure: 'phần',  tax: 5, showOnKds: true,  description: 'Khoai tây chiên giòn rụm bên ngoài, mềm bùi bên trong kèm tương ớt và mayo.' },
    { name: 'Gà rán popcorn',      categoryId: snacks.id,     price: 49_000, unitOfMeasure: 'phần',  tax: 5, showOnKds: true,  description: 'Ức gà cắt viên chiên giòn tẩm gia vị vừa miệng, chấm xốt cay ngọt.' },
    // Món chính
    { name: 'Paneer Pasta',        categoryId: mains.id,      price: 68_000, unitOfMeasure: 'đĩa',   tax: 5, showOnKds: true,  description: 'Mì ống penne sốt cà chua kem béo kiểu Ý kết hợp phô mai tươi đậm vị.' },
    { name: 'Club Sandwich',       categoryId: mains.id,      price: 58_000, unitOfMeasure: 'phần',  tax: 5, showOnKds: true,  description: 'Sandwich hai tầng đầy đặn với rau tươi, phô mai và xốt đặc biệt của quán.' },
    { name: 'Spaghetti Bolognese', categoryId: mains.id,      price: 75_000, unitOfMeasure: 'đĩa',   tax: 5, showOnKds: true,  description: 'Mì Ý sợi dai trộn xốt thịt bò bằm cà chua hầm chậm và phô mai Parmesan.' },
    // Tráng miệng
    { name: 'Chocolate Cake',      categoryId: desserts.id,   price: 48_000, unitOfMeasure: 'miếng', tax: 5, showOnKds: true,  description: 'Bánh sô-cô-la hai lớp mềm ẩm, đậm vị ca cao nguyên chất.' },
    { name: 'Gulab Jamun',         categoryId: desserts.id,   price: 30_000, unitOfMeasure: 'đĩa',   tax: 5, showOnKds: false, description: 'Bánh sữa chiên vàng mềm mịn ngâm siro thảo quả ngọt dịu ấm áp.' },
    { name: 'Tiramisu',            categoryId: desserts.id,   price: 55_000, unitOfMeasure: 'miếng', tax: 5, showOnKds: true,  description: 'Bánh tiramisu mềm mịn thấm đẫm cà phê espresso, kem mascarpone và ca cao.' },
    { name: 'Berry Cheesecake',    categoryId: desserts.id,   price: 52_000, unitOfMeasure: 'miếng', tax: 5, showOnKds: true,  description: 'Bánh phô mai lạnh mịn béo phủ lớp mứt quả mọng chua ngọt thanh mát.' },
  ];

  const products = {};
  for (const def of productDefs) {
    let p = await prisma.product.findFirst({ where: { name: def.name, organizationId: defaultOrgId } });
    if (!p) {
      p = await prisma.product.create({ data: { ...def, organizationId: defaultOrgId } });
    } else {
      p = await prisma.product.update({
        where: { id: p.id },
        data: {
          categoryId: def.categoryId,
          price: def.price,
          unitOfMeasure: def.unitOfMeasure,
          tax: def.tax,
          showOnKds: def.showOnKds,
          description: def.description,
        },
      });
    }
    products[p.name] = p;
  }
  console.log('  ✅ Products created/updated (32)');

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
  console.log('  ✅ Payment methods created');

  /* ── 5. FLOORS & TABLES ────────────────────────────── */
  let groundFloor = await prisma.floor.findFirst({ where: { name: 'Ground Floor', organizationId: defaultOrgId } });
  if (!groundFloor) groundFloor = await prisma.floor.create({ data: { name: 'Ground Floor', organizationId: defaultOrgId } });

  let rooftop = await prisma.floor.findFirst({ where: { name: 'Rooftop', organizationId: defaultOrgId } });
  if (!rooftop) rooftop = await prisma.floor.create({ data: { name: 'Rooftop', organizationId: defaultOrgId } });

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
  console.log('  ✅ Floors & tables created');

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
  console.log('  ✅ Coupons created (WELCOME20, SAVE50, FLAT10)');

  /* ── 7. PROMOTION ──────────────────────────────────── */
  const existingPromo = await prisma.promotion.findFirst({ where: { name: 'Happy Hour Deal', organizationId: defaultOrgId } });
  if (!existingPromo) {
    await prisma.promotion.create({
      data: {
        name: 'Happy Hour Deal',
        discountType: 'PERCENTAGE',
        discountValue: 5,
        applyTo: 'ORDER',
        minOrderAmount: 90_000,
        isActive: true,
        organizationId: defaultOrgId,
      },
    });
  }
  console.log('  ✅ Promotion created (5% off orders ≥ 90.000 ₫)');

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
  console.log('  ✅ POS session opened (9:00 AM today, by Rahul)');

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
      { productId: products['Veg Sandwich'].id,  quantity: 2, unitPrice: Number(products['Veg Sandwich'].price) },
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
      { productId: products['Cold Coffee'].id,   quantity: 2, unitPrice: Number(products['Cold Coffee'].price) },
      { productId: products['Paneer Pasta'].id,  quantity: 1, unitPrice: Number(products['Paneer Pasta'].price) },
      { productId: products['Chocolate Cake'].id,quantity: 1, unitPrice: Number(products['Chocolate Cake'].price) },
    ];
    const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0); // 198,000 VND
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
      { productId: products['Cheese Toast'].id,  quantity: 3, unitPrice: Number(products['Cheese Toast'].price) },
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
      { productId: products['Club Sandwich'].id, quantity: 1, unitPrice: Number(products['Club Sandwich'].price) },
      { productId: products['Mango Lassi'].id,   quantity: 2, unitPrice: Number(products['Mango Lassi'].price) },
    ];
    const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0); // 126,000 VND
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
  console.log('  ✅ 4 PAID orders created');

  // ORD-005: SENT_TO_KITCHEN — Table T3 (shows on KDS)
  {
    const lines = [
      { productId: products['Masala Chai'].id,   quantity: 2, unitPrice: Number(products['Masala Chai'].price) },
      { productId: products['Paneer Pasta'].id,  quantity: 1, unitPrice: Number(products['Paneer Pasta'].price) },
      { productId: products['Gulab Jamun'].id,   quantity: 2, unitPrice: Number(products['Gulab Jamun'].price) },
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
      { productId: products['Cold Coffee'].id,     quantity: 1, unitPrice: Number(products['Cold Coffee'].price) },
      { productId: products['Club Sandwich'].id,   quantity: 2, unitPrice: Number(products['Club Sandwich'].price) },
      { productId: products['Chocolate Cake'].id,  quantity: 1, unitPrice: Number(products['Chocolate Cake'].price) },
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
  console.log('  ✅ 2 SENT_TO_KITCHEN orders created (visible on KDS)');

  // ORD-007: DRAFT — Table T4
  {
    const lines = [
      { productId: products['Iced Americano'].id, quantity: 2, unitPrice: Number(products['Iced Americano'].price) },
      { productId: products['Veg Sandwich'].id,   quantity: 1, unitPrice: Number(products['Veg Sandwich'].price) },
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
  console.log('  ✅ 1 DRAFT order created (Table T4 shows as occupied)');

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
  console.log('  ✅ 1 CANCELLED order created');

  /* ── 10. Session totals snapshot ───────────────────── */
  const paidOrders = await prisma.order.findMany({
    where: { sessionId: session.id, status: 'PAID', organizationId: defaultOrgId },
  });
  const sessionRevenue = paidOrders.reduce((s, o) => s + parseFloat(o.total), 0);
  await prisma.posSession.update({
    where: { id: session.id },
    data: { totalOrders: paidOrders.length, totalRevenue: sessionRevenue },
  });

  console.log('\n🎉 Seed complete! Summary:');
  console.log(`   👤 Users:       3 (1 admin, 2 employees)`);
  console.log(`   🏷️  Categories:  7`);
  console.log(`   🛍️  Products:    32`);
  console.log(`   🪑 Tables:      8 (2 floors)`);
  console.log(`   🎫 Coupons:     3`);
  console.log(`   📋 Orders:      8 (4 PAID, 2 KITCHEN, 1 DRAFT, 1 CANCELLED)`);
  console.log(`   💰 Revenue:     ${sessionRevenue.toLocaleString('vi-VN')} ₫`);
  console.log(`\n   🔑 Login: admin@cafe.com / Admin@123`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
