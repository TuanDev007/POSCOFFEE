// Suggested amounts per serving. These never create stock or recipes automatically.
const templates = {
  'Americano đá': 'Cà phê hạt:18:g|Nước lọc:120:ml|Đá viên:150:g',
  'Bánh mì nướng phô mai': 'Bánh mì:1:ổ|Phô mai cheddar:35:g|Rau thơm:2:g',
  'Bánh phô mai quả mọng': 'Bánh phô mai quả mọng:1:miếng',
  'Bánh sô cô la': 'Bánh sô cô la:1:lát',
  'Bánh sừng bò bơ': 'Bánh sừng bò bơ:1:cái',
  'Bánh sữa Gulab Jamun': 'Bánh sữa Gulab Jamun:2:viên|Siro bạch đậu khấu:30:ml',
  'Bạc xỉu': 'Cà phê phin xay:12:g|Sữa tươi:100:ml|Sữa đặc:25:ml|Đá viên:150:g',
  'Cappuccino': 'Cà phê hạt:18:g|Sữa tươi:120:ml',
  'Cà phê muối': 'Cà phê phin xay:20:g|Sữa đặc:20:ml|Kem muối:40:ml|Đá viên:140:g',
  'Cà phê sữa lạnh': 'Cà phê hạt:18:g|Sữa tươi:100:ml|Sữa đặc:20:ml|Siro sô cô la:15:ml|Đá viên:180:g',
  'Cà phê sữa đá': 'Cà phê phin xay:20:g|Sữa đặc:30:ml|Đá viên:150:g',
  'Cà phê ủ lạnh cam sả': 'Cà phê ủ lạnh:120:ml|Cam vàng:50:g|Siro sả:15:ml|Đá viên:150:g',
  'Espresso': 'Cà phê hạt:18:g',
  'Gà rán popcorn': 'Ức gà:150:g|Bột chiên giòn:35:g|Dầu ăn:20:ml|Xốt cay ngọt:20:g',
  'Khoai tây chiên': 'Khoai tây đông lạnh:150:g|Dầu ăn:15:ml|Tương ớt:15:g|Mayonnaise:15:g',
  'Lassi xoài': 'Thịt xoài:120:g|Sữa chua:100:g|Đá viên:100:g',
  'Latte matcha': 'Bột matcha:4:g|Sữa tươi:160:ml|Đá viên:150:g',
  'Latte nóng': 'Cà phê hạt:18:g|Sữa tươi:180:ml',
  'Macchiato caramel': 'Cà phê hạt:18:g|Sữa tươi:150:ml|Xốt caramel:20:ml',
  'Mì Ý phô mai paneer': 'Mì penne khô:90:g|Xốt cà chua kem:100:g|Phô mai paneer:60:g',
  'Mì Ý sốt bò bằm': 'Mì spaghetti khô:90:g|Xốt bò bằm:120:g|Phô mai Parmesan:10:g',
  'Nước ép cam tươi': 'Cam vàng:500:g',
  'Sandwich nhiều tầng': 'Bánh mì sandwich:3:lát|Rau củ sơ chế:80:g|Phô mai cheddar:25:g|Xốt sandwich:20:g',
  'Sandwich rau củ': 'Bánh mì sandwich:2:lát|Rau củ sơ chế:80:g|Xốt bạc hà:20:g',
  'Sinh tố bơ': 'Thịt bơ:120:g|Sữa tươi:80:ml|Sữa đặc:25:ml|Đá viên:120:g',
  'Sinh tố dâu tây': 'Dâu tây:120:g|Sữa chua:100:g|Đá viên:120:g',
  'Sô cô la nóng': 'Bột ca cao:20:g|Sữa tươi:180:ml|Kem tươi:25:ml',
  'Tiramisu': 'Tiramisu:1:miếng',
  'Trà sữa Masala': 'Hồng trà khô:5:g|Sữa tươi:150:ml|Gia vị Masala:3:g|Đường:15:g',
  'Trà sữa trân châu': 'Hồng trà khô:6:g|Sữa tươi:120:ml|Trân châu đường đen đã nấu:60:g|Đá viên:150:g',
  'Trà vải hoa hồng': 'Trà ô long khô:5:g|Vải ngâm:50:g|Siro hoa hồng:15:ml|Đá viên:150:g',
  'Trà đào cam sả': 'Hồng trà khô:5:g|Đào ngâm:50:g|Cam vàng:40:g|Siro sả:15:ml|Đá viên:150:g',
};

export function suggestedLines(name) {
  if (!Object.hasOwn(templates, name)) return [];
  return templates[name].split('|').map(entry => {
    const [name, qty, unit] = entry.split(':');
    return { name, qty: Number(qty), unit };
  });
}
