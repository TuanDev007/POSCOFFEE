/**
 * bulk_seed.js — Add bulk demo data to both databases
 * Usage:
 *   node bulk_seed.js                         ← local DB (.env)
 *   DATABASE_URL="<prod_url>" node bulk_seed.js ← deployed DB
 *
 * Adds (idempotent — safe to run multiple times):
 *   20 categories, 100 products, 10 coupons,
 *   25 orders, 20 tables across 3 tầng, 5 nhân viên
 *   → for admin@cafe.com AND meetc8030@gmail.com
 */

require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const prisma = new PrismaClient();

const ORG_ID = '00000000-0000-0000-0000-000000000000';
const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
const minsAgo = (n) => new Date(Date.now() - n * 60 * 1000);
const daysAgo = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

async function main() {
  console.log('\n🌱  Đang tạo dữ liệu mẫu mở rộng…\n');

  /* ── 0. Ensure org exists ──────────────────────────── */
  await prisma.organization.upsert({
    where: { id: ORG_ID },
    update: { name: 'Quán cà phê mẫu' },
    create: { id: ORG_ID, name: 'Quán cà phê mẫu' },
  });

  /* ── 1. Users ──────────────────────────────────────── */
  const adminPw   = await bcrypt.hash('Admin@123', 12);
  const meetPw    = await bcrypt.hash('Meet@8030', 12);
  const empPw     = await bcrypt.hash('Emp@1234', 12);

  // Ensure admin@cafe.com exists
  const admin = await prisma.user.upsert({
    where: { email: 'admin@cafe.com' },
    update: { organizationId: ORG_ID },
    create: { name: 'Quản trị viên', email: 'admin@cafe.com', password: adminPw, role: 'ADMIN', organizationId: ORG_ID },
  });

  // Add meetc8030@gmail.com as admin
  const meetAdmin = await prisma.user.upsert({
    where: { email: 'meetc8030@gmail.com' },
    update: { organizationId: ORG_ID, role: 'ADMIN' },
    create: { name: 'Meet Chauhan', email: 'meetc8030@gmail.com', password: meetPw, role: 'ADMIN', organizationId: ORG_ID },
  });

  // 5 new employees
  const employeeDefs = [
    { name: 'Rahul Sharma',  email: 'rahul@cafe.com',  pass: 'Rahul@123'  },
    { name: 'Priya Patel',   email: 'priya@cafe.com',  pass: 'Priya@123'  },
    { name: 'Amit Kumar',    email: 'amit@cafe.com',   pass: 'Emp@1234'   },
    { name: 'Sneha Mehta',   email: 'sneha@cafe.com',  pass: 'Emp@1234'   },
    { name: 'Rohan Verma',   email: 'rohan@cafe.com',  pass: 'Emp@1234'   },
  ];
  const employees = [];
  for (const def of employeeDefs) {
    const pw = await bcrypt.hash(def.pass, 12);
    const u = await prisma.user.upsert({
      where: { email: def.email },
      update: { organizationId: ORG_ID },
      create: { name: def.name, email: def.email, password: pw, role: 'EMPLOYEE', organizationId: ORG_ID },
    });
    employees.push(u);
  }
  console.log(`  ✅  Tài khoản: admin@cafe.com, meetc8030@gmail.com + 5 nhân viên`);

  /* ── 2. 20 Categories ──────────────────────────────── */
  const categoryDefs = [
    { name: 'Đồ uống nóng',      color: '#E53E3E' },
    { name: 'Đồ uống lạnh',     color: '#3182CE' },
    { name: 'Món ăn nhẹ',          color: '#DD6B20' },
    { name: 'Món chính',           color: '#38A169' },
    { name: 'Tráng miệng',        color: '#805AD5' },
    { name: 'Nước ép',          color: '#F6AD55' },
    { name: 'Sữa lắc',      color: '#9F7AEA' },
    { name: 'Salad',          color: '#68D391' },
    { name: 'Súp',           color: '#FC8181' },
    { name: 'Khai vị',        color: '#F6E05E' },
    { name: 'Burger',         color: '#FBBF24' },
    { name: 'Pizza',           color: '#EF4444' },
    { name: 'Mì Ý',           color: '#F97316' },
    { name: 'Cơm tô',      color: '#10B981' },
    { name: 'Bánh cuộn',   color: '#06B6D4' },
    { name: 'Đồ uống',       color: '#8B5CF6' },
    { name: 'Bánh nướng',          color: '#F59E0B' },
    { name: 'Kem',       color: '#EC4899' },
    { name: 'Đồ uống dinh dưỡng',   color: '#84CC16' },
    { name: 'Món đặc biệt',        color: '#14B8A6' },
  ];

  const cats = {};
  for (const def of categoryDefs) {
    const c = await prisma.productCategory.upsert({
      where: { organizationId_name: { organizationId: ORG_ID, name: def.name } },
      update: {},
      create: { ...def, organizationId: ORG_ID },
    });
    cats[def.name] = c;
  }
  console.log('  ✅  Đã kiểm tra 20 danh mục');

  /* ── 3. 100 Products ───────────────────────────────── */
  const productDefs = [
    // Hot Drinks (10)
    { name: 'Espresso',           cat: 'Đồ uống nóng',    price: 24_000,  tax: 5,  uom: 'tách'   },
    { name: 'Cappuccino',         cat: 'Đồ uống nóng',    price: 36_000, tax: 5,  uom: 'tách'   },
    { name: 'Latte',              cat: 'Đồ uống nóng',    price: 39_000, tax: 5,  uom: 'tách'   },
    { name: 'Trà sữa Masala',        cat: 'Đồ uống nóng',    price: 18_000,  tax: 5,  uom: 'tách'   },
    { name: 'Trà xanh',          cat: 'Đồ uống nóng',    price: 27_000,  tax: 5,  uom: 'tách'   },
    { name: 'Sô cô la nóng',      cat: 'Đồ uống nóng',    price: 42_000, tax: 5,  uom: 'tách'   },
    { name: 'Americano',          cat: 'Đồ uống nóng',    price: 30_000, tax: 5,  uom: 'tách'   },
    { name: 'Cà phê Flat White',         cat: 'Đồ uống nóng',    price: 39_000, tax: 5,  uom: 'tách'   },
    { name: 'Cortado',            cat: 'Đồ uống nóng',    price: 33_000, tax: 5,  uom: 'tách'   },
    { name: 'Macchiato',          cat: 'Đồ uống nóng',    price: 36_000, tax: 5,  uom: 'tách'   },
    // Cold Drinks (10)
    { name: 'Cà phê sữa lạnh',        cat: 'Đồ uống lạnh',   price: 45_000, tax: 5,  uom: 'ly' },
    { name: 'Americano đá',     cat: 'Đồ uống lạnh',   price: 42_000, tax: 5,  uom: 'ly' },
    { name: 'Cà phê ủ lạnh',          cat: 'Đồ uống lạnh',   price: 54_000, tax: 5,  uom: 'ly' },
    { name: 'Lassi xoài',        cat: 'Đồ uống lạnh',   price: 36_000, tax: 5,  uom: 'ly' },
    { name: 'Soda chanh',         cat: 'Đồ uống lạnh',   price: 24_000,  tax: 5,  uom: 'ly' },
    { name: 'Mojito không cồn',      cat: 'Đồ uống lạnh',   price: 39_000, tax: 5,  uom: 'ly' },
    { name: 'Trà đá',           cat: 'Đồ uống lạnh',   price: 30_000, tax: 5,  uom: 'ly' },
    { name: 'Nước khoáng có ga',    cat: 'Đồ uống lạnh',   price: 18_000,  tax: 0,  uom: 'chai'},
    { name: 'Sữa lắc Oreo',         cat: 'Đồ uống lạnh',   price: 48_000, tax: 5,  uom: 'ly' },
    { name: 'Sữa lắc dâu',   cat: 'Đồ uống lạnh',   price: 45_000, tax: 5,  uom: 'ly' },
    // Snacks (5)
    { name: 'Sandwich rau củ',       cat: 'Món ăn nhẹ',        price: 39_000, tax: 5,  uom: 'cái' },
    { name: 'Bánh mì nướng phô mai',       cat: 'Món ăn nhẹ',        price: 33_000, tax: 5,  uom: 'cái' },
    { name: 'Bánh ngô nachos',             cat: 'Món ăn nhẹ',        price: 54_000, tax: 10, uom: 'đĩa' },
    { name: 'Khoai tây chiên',       cat: 'Món ăn nhẹ',        price: 36_000, tax: 10, uom: 'đĩa' },
    { name: 'Hành tây chiên vòng',        cat: 'Món ăn nhẹ',        price: 42_000, tax: 10, uom: 'đĩa' },
    // Mains (5)
    { name: 'Mì Ý phô mai paneer',       cat: 'Món chính',         price: 66_000, tax: 5,  uom: 'đĩa' },
    { name: 'Sandwich nhiều tầng',      cat: 'Món chính',         price: 54_000, tax: 5,  uom: 'cái' },
    { name: 'Gà nướng',    cat: 'Món chính',         price: 84_000, tax: 10, uom: 'đĩa' },
    { name: 'Rau củ thập cẩm',        cat: 'Món chính',         price: 75_000, tax: 5,  uom: 'đĩa' },
    { name: 'Cá và khoai tây chiên',       cat: 'Món chính',         price: 96_000, tax: 10, uom: 'đĩa' },
    // Desserts (5)
    { name: 'Bánh sô cô la',     cat: 'Tráng miệng',      price: 42_000, tax: 5,  uom: 'lát' },
    { name: 'Bánh sữa Gulab Jamun',        cat: 'Tráng miệng',      price: 24_000,  tax: 5,  uom: 'đĩa' },
    { name: 'Tiramisu',           cat: 'Tráng miệng',      price: 54_000, tax: 5,  uom: 'lát' },
    { name: 'Bánh brownie',            cat: 'Tráng miệng',      price: 36_000, tax: 5,  uom: 'cái' },
    { name: 'Bánh phô mai',         cat: 'Tráng miệng',      price: 48_000, tax: 5,  uom: 'lát' },
    // Juices (5)
    { name: 'Nước ép cam',       cat: 'Nước ép',        price: 30_000, tax: 0,  uom: 'ly' },
    { name: 'Nước ép dưa hấu',   cat: 'Nước ép',        price: 27_000,  tax: 0,  uom: 'ly' },
    { name: 'Nước ép dứa',    cat: 'Nước ép',        price: 30_000, tax: 0,  uom: 'ly' },
    { name: 'Nước ép trái cây hỗn hợp',  cat: 'Nước ép',        price: 36_000, tax: 0,  uom: 'ly' },
    { name: 'Nước mía',    cat: 'Nước ép',        price: 21_000,  tax: 0,  uom: 'ly' },
    // Milkshakes (5)
    { name: 'Sữa lắc sô cô la',    cat: 'Sữa lắc',    price: 48_000, tax: 5,  uom: 'ly' },
    { name: 'Sữa lắc vani',      cat: 'Sữa lắc',    price: 45_000, tax: 5,  uom: 'ly' },
    { name: 'Sữa lắc xoài',        cat: 'Sữa lắc',    price: 48_000, tax: 5,  uom: 'ly' },
    { name: 'Sữa lắc chuối',       cat: 'Sữa lắc',    price: 42_000, tax: 5,  uom: 'ly' },
    { name: 'Sữa lắc caramel bơ', cat: 'Sữa lắc',    price: 51_000, tax: 5,  uom: 'ly' },
    // Salads (5)
    { name: 'Salad Caesar',       cat: 'Salad',        price: 54_000, tax: 5,  uom: 'tô'  },
    { name: 'Salad Hy Lạp',        cat: 'Salad',        price: 48_000, tax: 5,  uom: 'tô'  },
    { name: 'Salad rau vườn',       cat: 'Salad',        price: 42_000, tax: 5,  uom: 'tô'  },
    { name: 'Salad mì Ý',        cat: 'Salad',        price: 51_000, tax: 5,  uom: 'tô'  },
    { name: 'Salad trái cây',        cat: 'Salad',        price: 36_000, tax: 0,  uom: 'tô'  },
    // Soups (5)
    { name: 'Súp cà chua',        cat: 'Súp',         price: 36_000, tax: 5,  uom: 'tô'  },
    { name: 'Súp nấm',      cat: 'Súp',         price: 42_000, tax: 5,  uom: 'tô'  },
    { name: 'Súp ngô ngọt',    cat: 'Súp',         price: 39_000, tax: 5,  uom: 'tô'  },
    { name: 'Súp chua cay',    cat: 'Súp',         price: 39_000, tax: 5,  uom: 'tô'  },
    { name: 'Súp rau củ thanh',     cat: 'Súp',         price: 33_000, tax: 5,  uom: 'tô'  },
    // Starters (5)
    { name: 'Phô mai paneer nướng',       cat: 'Khai vị',      price: 75_000, tax: 10, uom: 'đĩa' },
    { name: 'Chả giò rau củ',   cat: 'Khai vị',      price: 48_000, tax: 10, uom: 'đĩa' },
    { name: 'Cánh gà',      cat: 'Khai vị',      price: 84_000, tax: 10, uom: 'đĩa' },
    { name: 'Nấm nhồi',  cat: 'Khai vị',      price: 54_000, tax: 10, uom: 'đĩa' },
    { name: 'Bánh mì nướng bruschetta',         cat: 'Khai vị',      price: 51_000, tax: 10, uom: 'đĩa' },
    // Burgers (5)
    { name: 'Burger rau củ',         cat: 'Burger',       price: 54_000, tax: 10, uom: 'cái' },
    { name: 'Burger phô mai',      cat: 'Burger',       price: 66_000, tax: 10, uom: 'cái' },
    { name: 'Burger gà',     cat: 'Burger',       price: 72_000, tax: 10, uom: 'cái' },
    { name: 'Burger hai lớp nhân',cat: 'Burger',       price: 84_000, tax: 10, uom: 'cái' },
    { name: 'Burger nấm',    cat: 'Burger',       price: 60_000, tax: 10, uom: 'cái' },
    // Pizza (5)
    { name: 'Pizza Margherita',   cat: 'Pizza',         price: 84_000, tax: 10, uom: 'cái' },
    { name: 'Pizza rau củ đặc biệt',  cat: 'Pizza',         price: 96_000, tax: 10, uom: 'cái' },
    { name: 'Pizza xúc xích pepperoni',    cat: 'Pizza',         price: 108_000, tax: 10, uom: 'cái' },
    { name: 'Pizza gà nướng BBQ',  cat: 'Pizza',         price: 114_000, tax: 10, uom: 'cái' },
    { name: 'Pizza kiểu đồng quê',    cat: 'Pizza',         price: 90_000, tax: 10, uom: 'cái' },
    // Pasta (5)
    { name: 'Mì ống sốt cà chua cay',   cat: 'Mì Ý',         price: 60_000, tax: 5,  uom: 'đĩa' },
    { name: 'Mì Ý xào tỏi',    cat: 'Mì Ý',         price: 63_000, tax: 5,  uom: 'đĩa' },
    { name: 'Nui phô mai',       cat: 'Mì Ý',         price: 66_000, tax: 5,  uom: 'đĩa' },
    { name: 'Mì Ý sốt pesto',        cat: 'Mì Ý',         price: 69_000, tax: 5,  uom: 'đĩa' },
    { name: 'Lasagna',            cat: 'Mì Ý',         price: 75_000, tax: 5,  uom: 'đĩa' },
    // Rice Bowls (5)
    { name: 'Cơm biryani rau củ',        cat: 'Cơm tô',    price: 60_000, tax: 5,  uom: 'tô'  },
    { name: 'Cơm biryani gà',    cat: 'Cơm tô',    price: 78_000, tax: 5,  uom: 'tô'  },
    { name: 'Cơm chiên',         cat: 'Cơm tô',    price: 54_000, tax: 5,  uom: 'tô'  },
    { name: 'Cơm húng quế Thái',    cat: 'Cơm tô',    price: 66_000, tax: 5,  uom: 'tô'  },
    { name: 'Tô hạt diêm mạch',        cat: 'Cơm tô',    price: 72_000, tax: 0,  uom: 'tô'  },
    // Wraps & Rolls (5)
    { name: 'Bánh cuộn phô mai paneer',        cat: 'Bánh cuộn', price: 48_000, tax: 5,  uom: 'cái' },
    { name: 'Bánh cuộn gà',       cat: 'Bánh cuộn', price: 54_000, tax: 5,  uom: 'cái' },
    { name: 'Bánh cuộn rau củ kiểu Ấn',        cat: 'Bánh cuộn', price: 36_000, tax: 5,  uom: 'cái' },
    { name: 'Bánh cuộn phô mai',        cat: 'Bánh cuộn', price: 45_000, tax: 5,  uom: 'cái' },
    { name: 'Bánh cuộn chả đậu gà',       cat: 'Bánh cuộn', price: 51_000, tax: 5,  uom: 'cái' },
    // Bakery (5)
    { name: 'Bánh sừng bò',          cat: 'Bánh nướng',        price: 27_000,  tax: 0,  uom: 'cái' },
    { name: 'Bánh muffin việt quất',   cat: 'Bánh nướng',        price: 30_000, tax: 0,  uom: 'cái' },
    { name: 'Bánh cuộn quế',      cat: 'Bánh nướng',        price: 33_000, tax: 0,  uom: 'cái' },
    { name: 'Bánh mì chuối',       cat: 'Bánh nướng',        price: 36_000, tax: 0,  uom: 'lát' },
    { name: 'Bánh mì men tự nhiên nướng',    cat: 'Bánh nướng',        price: 24_000,  tax: 0,  uom: 'lát' },
    // Ice Cream (3)
    { name: 'Kem vani',  cat: 'Kem',     price: 27_000,  tax: 0,  uom: 'viên' },
    { name: 'Kem sô cô la',cat: 'Kem',     price: 30_000, tax: 0,  uom: 'viên' },
    { name: 'Kem dâu',cat:'Kem',     price: 30_000, tax: 0,  uom: 'viên' },
    // Health Drinks (3)
    { name: 'Sinh tố giàu đạm',   cat: 'Đồ uống dinh dưỡng', price: 54_000, tax: 0,  uom: 'ly' },
    { name: 'Nước ép rau xanh',  cat: 'Đồ uống dinh dưỡng', price: 48_000, tax: 0,  uom: 'ly' },
    { name: 'Latte nghệ',     cat: 'Đồ uống dinh dưỡng', price: 42_000, tax: 5,  uom: 'tách'   },
    // Specials (4)
    { name: 'Món đặc biệt của đầu bếp',       cat: 'Món đặc biệt',      price: 105_000, tax: 10, uom: 'đĩa' },
    { name: 'Suất ăn sáng muộn cuối tuần', cat: 'Món đặc biệt',      price: 126_000, tax: 10, uom: 'phần'   },
    { name: 'Suất ăn A',       cat: 'Món đặc biệt',      price: 89_700, tax: 5,  uom: 'phần'   },
    { name: 'Suất ăn B',       cat: 'Món đặc biệt',      price: 104_700, tax: 5,  uom: 'phần'   },
  ];

  const prods = {};
  let createdCount = 0;
  for (const def of productDefs) {
    const catId = cats[def.cat].id;
    let p = await prisma.product.findFirst({ where: { name: def.name, organizationId: ORG_ID } });
    if (!p) {
      p = await prisma.product.create({
        data: {
          name: def.name,
          categoryId: catId,
          price: def.price,
          tax: def.tax,
          unitOfMeasure: def.uom,
          showOnKds: true,
          isActive: true,
          organizationId: ORG_ID,
        },
      });
      createdCount++;
    }
    prods[def.name] = p;
  }
  console.log(`  ✅  Món: đã tạo ${createdCount}, đã kiểm tra ${productDefs.length} món`);

  /* ── 4. Payment methods ─────────────────────────────── */
  for (const pm of [
    { name: 'CASH', isEnabled: true },
    { name: 'CARD', isEnabled: true },
  ]) {
    const exists = await prisma.paymentMethod.findFirst({ where: { name: pm.name, organizationId: ORG_ID } });
    if (!exists) await prisma.paymentMethod.create({ data: { ...pm, organizationId: ORG_ID } });
  }
  console.log('  ✅  Đã kiểm tra phương thức thanh toán');

  /* ── 5. 3 Floors + 20 Tables ────────────────────────── */
  const floorDefs = [
    { name: 'Tầng trệt', tables: ['G1','G2','G3','G4','G5','G6','G7','G8'] },
    { name: 'Tầng một',  tables: ['F1','F2','F3','F4','F5','F6','F7'] },
    { name: 'Sân thượng',      tables: ['R1','R2','R3','R4','R5'] },
  ];

  const allTables = {};
  for (const fd of floorDefs) {
    let floor = await prisma.floor.findFirst({ where: { name: fd.name, organizationId: ORG_ID } });
    if (!floor) floor = await prisma.floor.create({ data: { name: fd.name, organizationId: ORG_ID } });

    let xPos = 0;
    for (const tn of fd.tables) {
      let t = await prisma.table.findFirst({ where: { tableNumber: tn, organizationId: ORG_ID } });
      if (!t) {
        t = await prisma.table.create({
          data: {
            tableNumber: tn,
            seats: [2,4,4,6,2,4,6,4][Math.floor(Math.random()*8)],
            floorId: floor.id,
            isActive: true,
            x: xPos * 120,
            y: 80,
            shape: Math.random() > 0.5 ? 'square' : 'circle',
            organizationId: ORG_ID,
          },
        });
      }
      allTables[tn] = t;
      xPos++;
    }
  }
  console.log('  ✅  Đã kiểm tra 3 tầng và 20 bàn');

  /* ── 6. 10 Coupons ──────────────────────────────────── */
  const couponDefs = [
    { code: 'WELCOME20', discountType: 'PERCENTAGE', discountValue: 20 },
    { code: 'SAVE50',    discountType: 'FIXED',       discountValue: 15_000 },
    { code: 'FLAT10',    discountType: 'PERCENTAGE', discountValue: 10 },
    { code: 'SAVE10',    discountType: 'PERCENTAGE', discountValue: 10 },
    { code: 'MEET20',    discountType: 'PERCENTAGE', discountValue: 20 },
    { code: 'HAPPY15',   discountType: 'PERCENTAGE', discountValue: 15 },
    { code: 'FLAT100',   discountType: 'FIXED',       discountValue: 30_000 },
    { code: 'NEWUSER25', discountType: 'PERCENTAGE', discountValue: 25 },
    { code: 'VIP30',     discountType: 'PERCENTAGE', discountValue: 30 },
    { code: 'WEEKEND5',  discountType: 'PERCENTAGE', discountValue: 5  },
  ];
  for (const c of couponDefs) {
    await prisma.coupon.upsert({
      where: { organizationId_code: { organizationId: ORG_ID, code: c.code } },
      update: { isActive: true },
      create: { ...c, isActive: true, organizationId: ORG_ID },
    });
  }
  console.log('  ✅  Đã kiểm tra 10 mã giảm giá');

  /* ── 7. Promotions ──────────────────────────────────── */
  const promoDefs = [
    { name: 'Ưu đãi giờ vàng',  discountType: 'PERCENTAGE', discountValue: 5,  applyTo: 'ORDER', minOrderAmount: 90_000 },
    { name: 'Ưu đãi bữa trưa',    discountType: 'PERCENTAGE', discountValue: 10, applyTo: 'ORDER', minOrderAmount: 150_000 },
    { name: 'Ưu đãi cuối tuần',  discountType: 'FIXED',      discountValue: 15_000, applyTo: 'ORDER', minOrderAmount: 120_000 },
  ];
  for (const p of promoDefs) {
    const exists = await prisma.promotion.findFirst({ where: { name: p.name, organizationId: ORG_ID } });
    if (!exists) await prisma.promotion.create({ data: { ...p, isActive: true, organizationId: ORG_ID } });
  }
  console.log('  ✅  Đã kiểm tra 3 ưu đãi');

  /* ── 8. Open POS Session (if none open) ─────────────── */
  let session = await prisma.posSession.findFirst({
    where: { status: 'OPEN', organizationId: ORG_ID },
  });
  if (!session) {
    session = await prisma.posSession.create({
      data: {
        openedById: employees[0].id,
        status: 'OPEN',
        openedAt: new Date(new Date().setHours(9, 0, 0, 0)),
        organizationId: ORG_ID,
      },
    });
  }
  console.log(`  ✅  Ca bán hàng đã sẵn sàng (mã: ${session.id.slice(0,8)}…)`);

  /* ── 9. 25 Orders ───────────────────────────────────── */
  const paidMethods = ['CASH', 'CARD'];
  const tableKeys   = Object.keys(allTables);
  const productKeys = Object.keys(prods);
  const coupons     = [null, null, null, 'FLAT10', 'SAVE50', 'WELCOME20', 'HAPPY15'];
  const creators    = [admin, meetAdmin, ...employees];

  // Clean up any previously seeded bulk orders to stay idempotent
  const existingBulkNums = Array.from({ length: 25 }, (_, i) => `BULK-${String(i+1).padStart(3,'0')}`);
  await prisma.order.deleteMany({ where: { orderNumber: { in: existingBulkNums }, organizationId: ORG_ID } });

  const orderStatuses = [
    'PAID','PAID','PAID','PAID','PAID','PAID','PAID','PAID','PAID','PAID',  // 10 paid
    'PAID','PAID','PAID','PAID','PAID',                                       // 15 paid
    'SENT_TO_KITCHEN','SENT_TO_KITCHEN',                                      // 2 kitchen
    'DRAFT','DRAFT',                                                          // 2 draft
    'CANCELLED','CANCELLED',                                                  // 2 cancelled
    'PAID','PAID','PAID',                                                     // 3 more paid (25 total)
  ];

  let createdOrders = 0;
  for (let i = 0; i < 25; i++) {
    const orderNum = `BULK-${String(i+1).padStart(3,'0')}`;
    const status   = orderStatuses[i];
    const creator  = creators[i % creators.length];
    const tableKey = Math.random() > 0.3 ? tableKeys[i % tableKeys.length] : null;
    const table    = tableKey ? allTables[tableKey] : null;
    const coupon   = coupons[i % coupons.length];
    const pm       = paidMethods[i % 3];

    // Pick 1-4 random products for this order
    const numLines = Math.floor(Math.random() * 3) + 1;
    const chosenKeys = [];
    for (let j = 0; j < numLines; j++) {
      chosenKeys.push(rand(productKeys));
    }

    const lines = chosenKeys.map(k => ({
      productId: prods[k].id,
      quantity:  Math.floor(Math.random() * 3) + 1,
      unitPrice: parseFloat(prods[k].price),
      lineTotal: parseFloat(prods[k].price) * (Math.floor(Math.random() * 3) + 1),
    }));
    // Correct lineTotal
    lines.forEach(l => { l.lineTotal = l.unitPrice * l.quantity; });

    const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
    let discountAmount = 0;
    if (coupon === 'FLAT10')   discountAmount = subtotal * 0.10;
    if (coupon === 'SAVE50')   discountAmount = Math.min(50, subtotal);
    if (coupon === 'WELCOME20') discountAmount = subtotal * 0.20;
    if (coupon === 'HAPPY15')  discountAmount = subtotal * 0.15;

    const afterDiscount = subtotal - discountAmount;
    // Per-product tax (simplified as average 5% for seed data)
    const taxAmount = lines.reduce((s, l) => {
      const p = prods[chosenKeys[lines.indexOf(l)] || productKeys[0]];
      return s + l.lineTotal * (parseFloat(p?.tax || 5) / 100);
    }, 0) * (afterDiscount / (subtotal || 1));

    const total = afterDiscount + taxAmount;
    const createdAt = daysAgo(Math.floor(Math.random() * 7)); // within last week

    try {
      const order = await prisma.order.create({
        data: {
          orderNumber: orderNum,
          sessionId:   session.id,
          createdById: creator.id,
          tableId:     table?.id || null,
          status,
          subtotal,
          taxAmount,
          discountAmount,
          total,
          paymentMethod:    status === 'PAID' ? pm : null,
          paymentReference: status === 'PAID' && pm === 'CARD' ? `TXN-${Math.floor(Math.random()*99999)}` : null,
          couponCode:       coupon,
          createdAt,
          organizationId: ORG_ID,
          lines: {
            create: lines.map(l => ({
              ...l,
              kdsStatus: status === 'SENT_TO_KITCHEN' ? 'PENDING' : 'PENDING',
            })),
          },
        },
      });

      // KDS ticket for kitchen orders
      if (status === 'SENT_TO_KITCHEN') {
        await prisma.kdsTicket.create({
          data: { orderId: order.id, stage: rand(['TO_COOK','PREPARING']), createdAt },
        });
        if (table) {
          await prisma.table.update({ where: { id: table.id }, data: { currentOrderId: order.id } });
        }
      }

      // Update session totals for paid orders
      if (status === 'PAID') {
        await prisma.posSession.update({
          where: { id: session.id },
          data: {
            totalOrders:  { increment: 1 },
            totalRevenue: { increment: total },
          },
        });
      }

      createdOrders++;
    } catch (e) {
      console.warn(`  ⚠️  Đã bỏ qua đơn ${orderNum}: ${e.message}`);
    }
  }
  console.log(`  ✅  ${createdOrders}/25 đơn đã tạo`);

  /* ── Summary ─────────────────────────────────────────── */
  console.log('\n══════════════════════════════════════════');
  console.log('  🎉  Đã tạo xong dữ liệu mẫu mở rộng!');
  console.log('══════════════════════════════════════════');
  console.log('  👤  Tài khoản:       admin@cafe.com + meetc8030@gmail.com + 5 nhân viên');
  console.log('  🏷️   Danh mục:  20');
  console.log('  🛍️   Món:    100');
  console.log('  🎫  Mã giảm giá:     10');
  console.log('  🪑  Bàn:      20 (3 tầng)');
  console.log('  📋  Đơn hàng:      25 (đã thanh toán/đã gửi bếp/nháp/đã hủy)');
  console.log('\n  🔑  admin@cafe.com       → Admin@123');
  console.log('  🔑  meetc8030@gmail.com  → Meet@8030');
  console.log('══════════════════════════════════════════\n');
}

main()
  .catch((e) => { console.error('\n❌ Tạo dữ liệu mẫu thất bại:', e.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
