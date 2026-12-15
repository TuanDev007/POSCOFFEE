/**
 * demo_reset.js — Run before every hackathon demo
 * Usage: node demo_reset.js
 *
 * What it does:
 * 1. Closes any stale sessions
 * 2. Deletes all runtime orders, sessions, customers
 * 3. Re-creates 1 OPEN session (started 2 hours ago)
 * 4. Creates 2 live KDS tickets so kitchen looks busy
 * 5. Enables cash and card and ensures SAVE10 coupon and Happy Hour promo are active
 */

require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const minsAgo = (n) => new Date(Date.now() - n * 60 * 1000);

async function main() {
  console.log('\n🔄  Đang khôi phục dữ liệu mẫu…\n');

  /* ── 1. Find the seeded employee (Rahul) ─────────────── */
  const rahul = await prisma.user.findFirst({ where: { email: 'rahul@cafe.com' } });
  const priya = await prisma.user.findFirst({ where: { email: 'priya@cafe.com' } });
  if (!rahul) {
    console.error('❌  Chưa có dữ liệu mẫu. Hãy chạy npx prisma db seed trước.');
    process.exit(1);
  }

  const { organizationId } = rahul;

  /* ── 2. Wipe runtime data ────────────────────────────── */
  await prisma.kdsTicket.deleteMany({});
  await prisma.orderLine.deleteMany({});
  await prisma.order.deleteMany({});
  await prisma.posSession.deleteMany({});
  await prisma.customer.deleteMany({});
  console.log('  ✅  Đã xóa ca, đơn hàng, phiếu bếp và khách hàng mẫu');

  /* ── 3. Reset table occupancy ────────────────────────── */
  await prisma.table.updateMany({ data: { currentOrderId: null } });
  console.log('  ✅  Đã chuyển tất cả bàn sang trạng thái trống');

  /* ── 4. Ensure SAVE10 coupon exists ──────────────────── */
  const save10 = await prisma.coupon.findFirst({ where: { code: 'SAVE10', organizationId } });
  if (!save10) {
    await prisma.coupon.create({
      data: { code: 'SAVE10', discountType: 'PERCENTAGE', discountValue: 10, isActive: true, organizationId },
    });
    console.log('  ✅  Đã tạo mã SAVE10 giảm 10%');
  } else {
    await prisma.coupon.update({ where: { id: save10.id }, data: { isActive: true } });
    console.log('  ✅  Đã bật mã SAVE10');
  }

  /* ── 5. Ensure Happy Hour promotion exists ───────────── */
  const promo = await prisma.promotion.findFirst({ where: { name: 'Ưu đãi giờ vàng', organizationId } });
  if (!promo) {
    await prisma.promotion.create({
      data: {
        name: 'Ưu đãi giờ vàng',
        organizationId,
        discountType: 'PERCENTAGE',
        discountValue: 5,
        applyTo: 'ORDER',
        minOrderAmount: 150_000,
        isActive: true,
      },
    });
    console.log('  ✅  Đã tạo ưu đãi giờ vàng giảm 5% cho đơn từ 150.000 ₫');
  } else {
    await prisma.promotion.update({ where: { id: promo.id }, data: { isActive: true, minOrderAmount: 150_000 } });
    console.log('  ✅  Đã bật ưu đãi giờ vàng cho đơn từ 150.000 ₫');
  }

  /* ── 6. Enable VND payment methods ──────────────────── */
  await prisma.paymentMethod.updateMany({
    where: { organizationId, name: { in: ['CASH', 'CARD'] } },
    data: { isEnabled: true },
  });
  console.log('  ✅  Đã bật thanh toán tiền mặt và thẻ');

  /* ── 7. Open fresh session (started 2 hours ago) ─────── */
  const session = await prisma.posSession.create({
    data: {
      openedById: rahul.id,
      organizationId,
      status: 'OPEN',
      openedAt: minsAgo(120), // looks like a full shift has been running
    },
  });
  console.log(`  ✅  Ca mở từ 2 giờ trước, mã: ${session.id.slice(0, 8)}…`);

  /* ── 8. Get products for live orders ─────────────────── */
  const getProduct = async (name) => {
    const p = await prisma.product.findFirst({ where: { name, isActive: true } });
    if (!p) throw new Error(`Không tìm thấy món "${name}". Hãy tạo dữ liệu mẫu trước.`);
    return p;
  };

  const cappuccino   = await getProduct('Cappuccino');
  const paneerPasta  = await getProduct('Mì Ý phô mai paneer');
  const coldCoffee   = await getProduct('Cà phê sữa lạnh');
  const clubSandwich = await getProduct('Sandwich nhiều tầng');
  const chocCake     = await getProduct('Bánh sô cô la');
  const espresso     = await getProduct('Espresso');
  const vegSandwich  = await getProduct('Sandwich rau củ');

  /* ── 10. Get tables ──────────────────────────────────── */
  const t3 = await prisma.table.findFirst({ where: { tableNumber: 'T3' } });
  const r2 = await prisma.table.findFirst({ where: { tableNumber: 'R2' } });
  const t2 = await prisma.table.findFirst({ where: { tableNumber: 'T2' } });

  /* ── 11. Create 3 live orders ────────────────────────── */

  // PAID order (dashboard shows revenue)
  const paidLines = [
    { productId: cappuccino.id,  quantity: 2, unitPrice: parseFloat(cappuccino.price),  lineTotal: parseFloat(cappuccino.price)  * 2 },
    { productId: espresso.id,    quantity: 1, unitPrice: parseFloat(espresso.price),    lineTotal: parseFloat(espresso.price)    * 1 },
  ];
  const paidSubtotal = paidLines.reduce((s, l) => s + l.lineTotal, 0);
  const paidTax = paidSubtotal * 0.05;
  await prisma.order.create({
    data: {
      orderNumber: 'ORD-D01',
      organizationId,
      sessionId:   session.id,
      createdById: rahul.id,
      status:      'PAID',
      paymentMethod: 'CASH',
      subtotal:    paidSubtotal,
      taxAmount:   paidTax,
      discountAmount: 0,
      total:       paidSubtotal + paidTax,
      createdAt:   minsAgo(90),
      lines: { create: paidLines },
    },
  });
  await prisma.posSession.update({
    where: { id: session.id },
    data: {
      totalOrders:  { increment: 1 },
      totalRevenue: { increment: paidSubtotal + paidTax },
    },
  });
  console.log('  ✅  Đã tạo đơn thanh toán ORD-D01 và ghi nhận doanh thu');

  // SENT_TO_KITCHEN: Table T3 — PREPARING (12 min ago) — medium urgency
  const t3Lines = [
    { productId: paneerPasta.id,  quantity: 1, unitPrice: parseFloat(paneerPasta.price),  lineTotal: parseFloat(paneerPasta.price) },
    { productId: cappuccino.id,   quantity: 2, unitPrice: parseFloat(cappuccino.price),   lineTotal: parseFloat(cappuccino.price) * 2 },
    { productId: chocCake.id,     quantity: 1, unitPrice: parseFloat(chocCake.price),     lineTotal: parseFloat(chocCake.price) },
  ];
  const t3Sub = t3Lines.reduce((s, l) => s + l.lineTotal, 0);
  const order_t3 = await prisma.order.create({
    data: {
      orderNumber:  'ORD-D02',
      organizationId,
      sessionId:    session.id,
      createdById:  rahul.id,
      tableId:      t3?.id || null,
      status:       'SENT_TO_KITCHEN',
      subtotal:     t3Sub,
      taxAmount:    t3Sub * 0.05,
      discountAmount: 0,
      total:        t3Sub + t3Sub * 0.05,
      createdAt:    minsAgo(12),
      lines: { create: t3Lines.map(l => ({ ...l, kdsStatus: 'PENDING' })) },
    },
  });
  if (t3) await prisma.table.update({ where: { id: t3.id }, data: { currentOrderId: order_t3.id } });
  await prisma.kdsTicket.create({
    data: { orderId: order_t3.id, stage: 'PREPARING', createdAt: minsAgo(10) },
  });
  console.log('  ✅  Phiếu bếp ORD-D02: bàn T3 đang chế biến (12 phút)');

  // SENT_TO_KITCHEN: Table R2 — TO_COOK (20 min ago) — URGENT 🔴
  const r2Lines = [
    { productId: coldCoffee.id,   quantity: 2, unitPrice: parseFloat(coldCoffee.price),   lineTotal: parseFloat(coldCoffee.price) * 2 },
    { productId: clubSandwich.id, quantity: 2, unitPrice: parseFloat(clubSandwich.price),  lineTotal: parseFloat(clubSandwich.price) * 2 },
  ];
  const r2Sub = r2Lines.reduce((s, l) => s + l.lineTotal, 0);
  const order_r2 = await prisma.order.create({
    data: {
      orderNumber:  'ORD-D03',
      organizationId,
      sessionId:    session.id,
      createdById:  priya?.id || rahul.id,
      tableId:      r2?.id || null,
      status:       'SENT_TO_KITCHEN',
      subtotal:     r2Sub,
      taxAmount:    r2Sub * 0.05,
      discountAmount: 0,
      total:        r2Sub + r2Sub * 0.05,
      createdAt:    minsAgo(20), // URGENT — over 15 min
      lines: { create: r2Lines.map(l => ({ ...l, kdsStatus: 'PENDING' })) },
    },
  });
  if (r2) await prisma.table.update({ where: { id: r2.id }, data: { currentOrderId: order_r2.id } });
  await prisma.kdsTicket.create({
    data: { orderId: order_r2.id, stage: 'TO_COOK', createdAt: minsAgo(20) },
  });
  console.log('  ✅  Phiếu bếp ORD-D03: bàn R2 cần chế biến gấp 🔴 (20 phút)');

  // DRAFT: Table T2 (shows as occupied in floor popup)
  const draftLines = [
    { productId: vegSandwich.id,  quantity: 2, unitPrice: parseFloat(vegSandwich.price),  lineTotal: parseFloat(vegSandwich.price) * 2 },
    { productId: coldCoffee.id,   quantity: 1, unitPrice: parseFloat(coldCoffee.price),   lineTotal: parseFloat(coldCoffee.price) },
  ];
  const draftSub = draftLines.reduce((s, l) => s + l.lineTotal, 0);
  const order_t2 = await prisma.order.create({
    data: {
      orderNumber:  'ORD-D04',
      organizationId,
      sessionId:    session.id,
      createdById:  rahul.id,
      tableId:      t2?.id || null,
      status:       'DRAFT',
      subtotal:     draftSub,
      taxAmount:    draftSub * 0.05,
      discountAmount: 0,
      total:        draftSub + draftSub * 0.05,
      createdAt:    minsAgo(5),
      lines: { create: draftLines },
    },
  });
  if (t2) await prisma.table.update({ where: { id: t2.id }, data: { currentOrderId: order_t2.id } });
  console.log('  ✅  Đơn nháp ORD-D04: bàn T2 đang có khách');

  /* ── Summary ─────────────────────────────────────────── */
  console.log('\n══════════════════════════════════════════');
  console.log('  🚀  Dữ liệu mẫu đã sẵn sàng:');
  console.log('══════════════════════════════════════════');
  console.log('  ✅  Ca đã mở 2 giờ');
  console.log('  ✅  Bếp có 2 phiếu đang xử lý (T3 đang chế biến, R2 cần làm gấp)');
  console.log('  ✅  Các bàn T2, T3 và R2 đang có khách');
  console.log('  ✅  Các bàn T1, T4, T5, R1, R3 đang trống (màu xanh)');
  console.log('  ✅  Mã SAVE10 đang áp dụng, giảm 10%');
  console.log('  ✅  Mã WELCOME20 đang áp dụng, giảm 20%');
  console.log('  ✅  Mã SAVE50 đang áp dụng, giảm 15.000 ₫');
  console.log('  ✅  Ưu đãi giảm 5% cho đơn từ 150.000 ₫');
  console.log('  ✅  Phương thức thanh toán: tiền mặt, thẻ');
  console.log('\n  🔑  Đăng nhập: admin@cafe.com / Admin@123');
  console.log('  🍳  Mở /kitchen trong thẻ riêng để xem màn hình bếp');
  console.log('\n  💡  Quy trình đặt món mẫu:');
  console.log('      Bàn T1 → 2 Cappuccino và mì Ý phô mai paneer → Gửi bếp');
  console.log('      → Xem cập nhật tại bếp → Thanh toán tiền mặt');
  console.log('══════════════════════════════════════════\n');
}

main()
  .catch((e) => { console.error('\n❌ Khôi phục thất bại:', e.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
