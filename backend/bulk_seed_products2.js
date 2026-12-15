/**
 * bulk_seed_products2.js — Add 100 MORE products (batch 2)
 * Usage:
 *   node bulk_seed_products2.js                          ← local DB
 *   DATABASE_URL="<prod_url>" node bulk_seed_products2.js ← deployed DB
 */

require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const ORG_ID = '00000000-0000-0000-0000-000000000000';

async function main() {
  console.log('\n🌱  Đang thêm danh sách món đợt hai…\n');

  // Fetch all existing categories
  const allCats = await prisma.productCategory.findMany({ where: { organizationId: ORG_ID } });
  const cats = {};
  for (const c of allCats) cats[c.name] = c;

  // Helper — skip if category missing
  const cat = (name) => {
    if (!cats[name]) throw new Error(`Không tìm thấy danh mục "${name}". Hãy chạy bulk_seed.js trước.`);
    return cats[name].id;
  };

  const productDefs = [
    // Hot Drinks — 8 more
    { name: 'Cà phê mocha',                   catName: 'Đồ uống nóng',    price: 40_500, tax: 5,  uom: 'tách'   },
    { name: 'Latte hạt phỉ',          catName: 'Đồ uống nóng',    price: 43_500, tax: 5,  uom: 'tách'   },
    { name: 'Latte vani',           catName: 'Đồ uống nóng',    price: 42_000, tax: 5,  uom: 'tách'   },
    { name: 'Latte trà gia vị',              catName: 'Đồ uống nóng',    price: 39_000, tax: 5,  uom: 'tách'   },
    { name: 'Latte matcha',            catName: 'Đồ uống nóng',    price: 48_000, tax: 5,  uom: 'tách'   },
    { name: 'Cappuccino nghệ',     catName: 'Đồ uống nóng',    price: 45_000, tax: 5,  uom: 'tách'   },
    { name: 'Cà phê bạch đậu khấu',         catName: 'Đồ uống nóng',    price: 37_500, tax: 5,  uom: 'tách'   },
    { name: 'Espresso đôi',             catName: 'Đồ uống nóng',    price: 33_000, tax: 5,  uom: 'tách'   },

    // Cold Drinks — 7 more
    { name: 'Matcha đá',             catName: 'Đồ uống lạnh',   price: 51_000, tax: 5,  uom: 'ly' },
    { name: 'Latte caramel đá',      catName: 'Đồ uống lạnh',   price: 52_500, tax: 5,  uom: 'ly' },
    { name: 'Soda Blue Lagoon',             catName: 'Đồ uống lạnh',   price: 45_000, tax: 5,  uom: 'ly' },
    { name: 'Nước chanh hoa hồng',           catName: 'Đồ uống lạnh',   price: 39_000, tax: 5,  uom: 'ly' },
    { name: 'Nước dưa leo mát lạnh',         catName: 'Đồ uống lạnh',   price: 36_000, tax: 5,  uom: 'ly' },
    { name: 'Soda me',           catName: 'Đồ uống lạnh',   price: 30_000, tax: 5,  uom: 'ly' },
    { name: 'Nước chanh dưa hấu',     catName: 'Đồ uống lạnh',   price: 42_000, tax: 5,  uom: 'ly' },

    // Snacks — 7 more
    { name: 'Khoai chiên vị peri peri',         catName: 'Món ăn nhẹ',        price: 42_000, tax: 10, uom: 'đĩa' },
    { name: 'Nachos thập cẩm',           catName: 'Món ăn nhẹ',        price: 66_000, tax: 10, uom: 'đĩa' },
    { name: 'Phô mai que mozzarella',       catName: 'Món ăn nhẹ',        price: 54_000, tax: 10, uom: 'đĩa' },
    { name: 'Bánh mì bơ tỏi',            catName: 'Món ăn nhẹ',        price: 30_000, tax: 5,  uom: 'đĩa' },
    { name: 'Bánh pita ăn kèm sốt đậu gà',        catName: 'Món ăn nhẹ',        price: 48_000, tax: 5,  uom: 'đĩa' },
    { name: 'Khoai chiên phô mai',            catName: 'Món ăn nhẹ',        price: 48_000, tax: 10, uom: 'đĩa' },
    { name: 'Ngô chiên giòn',             catName: 'Món ăn nhẹ',        price: 39_000, tax: 10, uom: 'đĩa' },

    // Mains — 8 more
    { name: 'Gà sốt bơ',          catName: 'Món chính',         price: 90_000, tax: 10, uom: 'đĩa' },
    { name: 'Đậu hầm bơ kiểu Ấn',             catName: 'Món chính',         price: 66_000, tax: 5,  uom: 'đĩa' },
    { name: 'Phô mai paneer xào gia vị',            catName: 'Món chính',         price: 78_000, tax: 5,  uom: 'đĩa' },
    { name: 'Bánh mì ăn kèm cà ri rau củ',               catName: 'Món chính',         price: 54_000, tax: 5,  uom: 'đĩa' },
    { name: 'Cà ri đậu gà kèm bánh chiên',           catName: 'Món chính',         price: 60_000, tax: 5,  uom: 'đĩa' },
    { name: 'Bánh dosa nhân khoai tây',             catName: 'Món chính',         price: 48_000, tax: 5,  uom: 'đĩa' },
    { name: 'Mì xào rau củ',             catName: 'Món chính',         price: 57_000, tax: 5,  uom: 'đĩa' },
    { name: 'Cơm chiên trứng',          catName: 'Món chính',         price: 54_000, tax: 5,  uom: 'đĩa' },

    // Desserts — 7 more
    { name: 'Kem kulfi',                   catName: 'Tráng miệng',      price: 30_000, tax: 0,  uom: 'cái' },
    { name: 'Bánh sữa rasmalai',                catName: 'Tráng miệng',      price: 36_000, tax: 0,  uom: 'đĩa' },
    { name: 'Chè gạo sữa kheer',                   catName: 'Tráng miệng',      price: 33_000, tax: 0,  uom: 'tô'  },
    { name: 'Mousse sô cô la',        catName: 'Tráng miệng',      price: 48_000, tax: 5,  uom: 'tách'   },
    { name: 'Panna cotta',             catName: 'Tráng miệng',      price: 45_000, tax: 5,  uom: 'tách'   },
    { name: 'Bánh quế',                  catName: 'Tráng miệng',      price: 54_000, tax: 5,  uom: 'đĩa' },
    { name: 'Kem trứng nướng',            catName: 'Tráng miệng',      price: 57_000, tax: 5,  uom: 'tách'   },

    // Juices — 6 more
    { name: 'Nước ép lựu',       catName: 'Nước ép',        price: 39_000, tax: 0,  uom: 'ly' },
    { name: 'Nước ép củ dền',          catName: 'Nước ép',        price: 33_000, tax: 0,  uom: 'ly' },
    { name: 'Nước ép cà rốt gừng',     catName: 'Nước ép',        price: 33_000, tax: 0,  uom: 'ly' },
    { name: 'Nước ép kiwi',              catName: 'Nước ép',        price: 36_000, tax: 0,  uom: 'ly' },
    { name: 'Nước ép ổi',             catName: 'Nước ép',        price: 30_000, tax: 0,  uom: 'ly' },
    { name: 'Nước dừa',           catName: 'Nước ép',        price: 27_000,  tax: 0,  uom: 'ly' },

    // Milkshakes — 5 more
    { name: 'Sữa lắc KitKat',            catName: 'Sữa lắc',    price: 54_000, tax: 5,  uom: 'ly' },
    { name: 'Sữa lắc caramel',           catName: 'Sữa lắc',    price: 51_000, tax: 5,  uom: 'ly' },
    { name: 'Sữa lắc bơ đậu phộng',     catName: 'Sữa lắc',    price: 57_000, tax: 5,  uom: 'ly' },
    { name: 'Sữa lắc hoa hồng',              catName: 'Sữa lắc',    price: 48_000, tax: 5,  uom: 'ly' },
    { name: 'Sữa lắc nghệ tây',           catName: 'Sữa lắc',    price: 60_000, tax: 5,  uom: 'ly' },

    // Salads — 5 more
    { name: 'Salad diêm mạch',            catName: 'Salad',        price: 60_000, tax: 5,  uom: 'tô'  },
    { name: 'Salad bơ',           catName: 'Salad',        price: 66_000, tax: 5,  uom: 'tô'  },
    { name: 'Salad đậu gà',          catName: 'Salad',        price: 54_000, tax: 5,  uom: 'tô'  },
    { name: 'Salad dưa hấu phô mai feta',   catName: 'Salad',        price: 57_000, tax: 5,  uom: 'tô'  },
    { name: 'Salad rau củ nướng',    catName: 'Salad',        price: 51_000, tax: 5,  uom: 'tô'  },

    // Soups — 5 more
    { name: 'Súp đậu lăng',             catName: 'Súp',         price: 39_000, tax: 5,  uom: 'tô'  },
    { name: 'Súp bí đỏ',            catName: 'Súp',         price: 42_000, tax: 5,  uom: 'tô'  },
    { name: 'Súp bông cải xanh',           catName: 'Súp',         price: 42_000, tax: 5,  uom: 'tô'  },
    { name: 'Súp rau củ kiểu Ý',         catName: 'Súp',         price: 45_000, tax: 5,  uom: 'tô'  },
    { name: 'Súp Manchow',            catName: 'Súp',         price: 39_000, tax: 5,  uom: 'tô'  },

    // Starters — 6 more
    { name: 'Phô mai paneer xào ớt',           catName: 'Khai vị',      price: 72_000, tax: 10, uom: 'đĩa' },
    { name: 'Chả rau củ kiểu Ấn',        catName: 'Khai vị',      price: 60_000, tax: 10, uom: 'đĩa' },
    { name: 'Nấm nướng tandoori',       catName: 'Khai vị',      price: 66_000, tax: 10, uom: 'đĩa' },
    { name: 'Mực chiên giòn',         catName: 'Khai vị',      price: 84_000, tax: 10, uom: 'đĩa' },
    { name: 'Bánh hấp dhokla',                  catName: 'Khai vị',      price: 36_000, tax: 5,  uom: 'đĩa' },
    { name: 'Bánh puri sữa chua',               catName: 'Khai vị',      price: 39_000, tax: 5,  uom: 'đĩa' },

    // Burgers — 5 more
    { name: 'Burger rau củ nướng BBQ',       catName: 'Burger',       price: 63_000, tax: 10, uom: 'cái' },
    { name: 'Burger ớt jalapeño cay',   catName: 'Burger',       price: 72_000, tax: 10, uom: 'cái' },
    { name: 'Burger thịt ép chảo',            catName: 'Burger',       price: 78_000, tax: 10, uom: 'cái' },
    { name: 'Burger sốt teriyaki',         catName: 'Burger',       price: 75_000, tax: 10, uom: 'cái' },
    { name: 'Burger ăn sáng',        catName: 'Burger',       price: 66_000, tax: 10, uom: 'cái' },

    // Pizza — 5 more
    { name: 'Pizza rau củ sốt pesto',      catName: 'Pizza',         price: 93_000, tax: 10, uom: 'cái' },
    { name: 'Pizza bốn loại phô mai',       catName: 'Pizza',         price: 105_000, tax: 10, uom: 'cái' },
    { name: 'Pizza nấm và ô liu',  catName: 'Pizza',         price: 96_000, tax: 10, uom: 'cái' },
    { name: 'Pizza phô mai paneer nướng',      catName: 'Pizza',         price: 102_000, tax: 10, uom: 'cái' },
    { name: 'Pizza kiểu Napoli',        catName: 'Pizza',         price: 108_000, tax: 10, uom: 'cái' },

    // Pasta — 5 more
    { name: 'Mì Ý phô mai và tiêu',            catName: 'Mì Ý',         price: 66_000, tax: 5,  uom: 'đĩa' },
    { name: 'Mì Ý sốt kem nấm',   catName: 'Mì Ý',         price: 69_000, tax: 5,  uom: 'đĩa' },
    { name: 'Mì Ý sốt cà chua húng quế',      catName: 'Mì Ý',         price: 60_000, tax: 5,  uom: 'đĩa' },
    { name: 'Mì Ý cải bó xôi và phô mai ricotta',   catName: 'Mì Ý',         price: 72_000, tax: 5,  uom: 'đĩa' },
    { name: 'Mì Ý rau củ mùa xuân',         catName: 'Mì Ý',         price: 63_000, tax: 5,  uom: 'đĩa' },

    // Rice Bowls — 5 more
    { name: 'Cơm biryani nấm',        catName: 'Cơm tô',    price: 63_000, tax: 5,  uom: 'tô'  },
    { name: 'Cơm chiên Tứ Xuyên',     catName: 'Cơm tô',    price: 57_000, tax: 5,  uom: 'tô'  },
    { name: 'Cơm trộn poke',               catName: 'Cơm tô',    price: 78_000, tax: 5,  uom: 'tô'  },
    { name: 'Cơm trộn Hàn Quốc',        catName: 'Cơm tô',    price: 75_000, tax: 5,  uom: 'tô'  },
    { name: 'Cơm dừa',            catName: 'Cơm tô',    price: 54_000, tax: 5,  uom: 'tô'  },

    // Wraps & Rolls — 5 more
    { name: 'Bánh cuộn trứng',                catName: 'Bánh cuộn', price: 39_000, tax: 5,  uom: 'cái' },
    { name: 'Bánh cuộn thịt shawarma',           catName: 'Bánh cuộn', price: 54_000, tax: 5,  uom: 'cái' },
    { name: 'Bánh burrito Mexico',         catName: 'Bánh cuộn', price: 60_000, tax: 5,  uom: 'cái' },
    { name: 'Bánh cuộn rau củ nướng',     catName: 'Bánh cuộn', price: 48_000, tax: 5,  uom: 'cái' },
    { name: 'Bánh cuộn sốt đậu gà',             catName: 'Bánh cuộn', price: 51_000, tax: 5,  uom: 'cái' },

    // Bakery — 5 more
    { name: 'Bánh muffin sô cô la',        catName: 'Bánh nướng',        price: 33_000, tax: 0,  uom: 'cái' },
    { name: 'Bánh sừng bò hạnh nhân',        catName: 'Bánh nướng',        price: 36_000, tax: 0,  uom: 'cái' },
    { name: 'Bánh cà rốt',             catName: 'Bánh nướng',        price: 39_000, tax: 0,  uom: 'lát' },
    { name: 'Bánh tart chanh',              catName: 'Bánh nướng',        price: 42_000, tax: 0,  uom: 'cái' },
    { name: 'Bánh mì focaccia',          catName: 'Bánh nướng',        price: 30_000, tax: 0,  uom: 'lát' },

    // Ice Cream — 5 more
    { name: 'Kem hạt dẻ cười',     catName: 'Kem',     price: 33_000, tax: 0,  uom: 'viên' },
    { name: 'Kem caramel bơ',  catName: 'Kem',     price: 30_000, tax: 0,  uom: 'viên' },
    { name: 'Kem sorbet xoài',            catName: 'Kem',     price: 36_000, tax: 0,  uom: 'viên' },
    { name: 'Kem bánh quy',         catName: 'Kem',     price: 39_000, tax: 0,  uom: 'viên' },
    { name: 'Kem ly trái cây',        catName: 'Kem',     price: 54_000, tax: 5,  uom: 'tô'  },

    // Health Drinks — 5 more
    { name: 'Tô sinh tố acai',      catName: 'Đồ uống dinh dưỡng', price: 60_000, tax: 0,  uom: 'tô'  },
    { name: 'Nước ép cỏ lúa mì',         catName: 'Đồ uống dinh dưỡng', price: 24_000,  tax: 0,  uom: 'suất nhỏ'  },
    { name: 'Nước nha đam',         catName: 'Đồ uống dinh dưỡng', price: 36_000, tax: 0,  uom: 'ly' },
    { name: 'Trà kombucha',                catName: 'Đồ uống dinh dưỡng', price: 45_000, tax: 0,  uom: 'ly' },
    { name: 'Nước chanh hạt chia',           catName: 'Đồ uống dinh dưỡng', price: 42_000, tax: 0,  uom: 'ly' },

    // Beverages — 5 new
    { name: 'Trà chanh gừng',        catName: 'Đồ uống',     price: 24_000,  tax: 5,  uom: 'tách'   },
    { name: 'Trà atisô đỏ đá',       catName: 'Đồ uống',     price: 33_000, tax: 5,  uom: 'ly' },
    { name: 'Nước chanh bạc hà',           catName: 'Đồ uống',     price: 30_000, tax: 5,  uom: 'ly' },
    { name: 'Nước gia vị jaljeera',                catName: 'Đồ uống',     price: 21_000,  tax: 0,  uom: 'ly' },
    { name: 'Sữa lên men',              catName: 'Đồ uống',     price: 18_000,  tax: 0,  uom: 'ly' },

    // Specials — 4 more
    { name: 'Suất ăn C',            catName: 'Món đặc biệt',      price: 119_700, tax: 5,  uom: 'phần'   },
    { name: 'Hộp món ngon gia đình',        catName: 'Món đặc biệt',      price: 239_700, tax: 10, uom: 'phần'   },
    { name: 'Suất ăn cho hai người',      catName: 'Món đặc biệt',      price: 209_700, tax: 10, uom: 'phần'   },
    { name: 'Suất ăn trẻ em',               catName: 'Món đặc biệt',      price: 59_700, tax: 5,  uom: 'phần'   },
  ];

  let created = 0;
  let skipped = 0;
  for (const def of productDefs) {
    const categoryId = cat(def.catName);
    const exists = await prisma.product.findFirst({
      where: { name: def.name, organizationId: ORG_ID },
    });
    if (!exists) {
      await prisma.product.create({
        data: {
          name:          def.name,
          categoryId,
          price:         def.price,
          tax:           def.tax,
          unitOfMeasure: def.uom,
          showOnKds:     true,
          isActive:      true,
          organizationId: ORG_ID,
        },
      });
      created++;
    } else {
      skipped++;
    }
  }

  const total = await prisma.product.count({ where: { organizationId: ORG_ID } });
  console.log(`  ✅  Đợt hai: đã tạo ${created} món, có ${skipped} món đã tồn tại`);
  console.log(`  📦  Tổng số món trong cơ sở dữ liệu: ${total}`);
  console.log('\n  🎉  Đã hoàn tất!\n');
}

main()
  .catch((e) => { console.error('\n❌ Thất bại:', e.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
