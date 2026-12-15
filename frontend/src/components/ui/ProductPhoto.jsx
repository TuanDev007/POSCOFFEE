const photos = new Map([
  ['Espresso', 'espresso.jpg'],
  ['Cappuccino', 'cappuccino.jpg'],
  ['Masala Chai', 'masala-chai.jpg'],
  ['Trà sữa Masala', 'masala-chai.jpg'],
  ['Hot Latte', 'hot-latte.jpg'],
  ['Latte nóng', 'hot-latte.jpg'],
  ['Caramel Macchiato', 'caramel-macchiato.jpg'],
  ['Macchiato caramel', 'caramel-macchiato.jpg'],
  ['Hot Chocolate', 'hot-chocolate.jpg'],
  ['Sô cô la nóng', 'hot-chocolate.jpg'],
  ['Cold Coffee', 'cold-coffee.jpg'],
  ['Cà phê sữa lạnh', 'cold-coffee.jpg'],
  ['Iced Americano', 'iced-americano.jpg'],
  ['Americano đá', 'iced-americano.jpg'],
  ['Cà phê sữa đá', 'ca-phe-sua-da.jpg'],
  ['Bạc xỉu', 'bac-xiu.jpg'],
  ['Cà phê muối', 'ca-phe-muoi.jpg'],
  ['Cold Brew Cam Sả', 'cold-brew-cam-sa.jpg'],
  ['Cà phê ủ lạnh cam sả', 'cold-brew-cam-sa.jpg'],
  ['Trà đào cam sả', 'tra-dao-cam-sa.jpg'],
  ['Trà vải hoa hồng', 'tra-vai-hoa-hong.jpg'],
  ['Matcha Latte', 'matcha-latte.jpg'],
  ['Latte matcha', 'matcha-latte.jpg'],
  ['Trà sữa trân châu', 'tra-sua-tran-chau.jpg'],
  ['Mango Lassi', 'mango-lassi.jpg'],
  ['Lassi xoài', 'mango-lassi.jpg'],
  ['Nước ép cam tươi', 'nuoc-ep-cam-tuoi.jpg'],
  ['Sinh tố bơ', 'sinh-to-bo.jpg'],
  ['Sinh tố dâu tây', 'sinh-to-dau-tay.jpg'],
  ['Veg Sandwich', 'veg-sandwich.jpg'],
  ['Sandwich rau củ', 'veg-sandwich.jpg'],
  ['Cheese Toast', 'cheese-toast.jpg'],
  ['Bánh mì nướng phô mai', 'cheese-toast.jpg'],
  ['Butter Croissant', 'butter-croissant.jpg'],
  ['Bánh sừng bò bơ', 'butter-croissant.jpg'],
  ['Khoai tây chiên', 'khoai-tay-chien.jpg'],
  ['Gà rán popcorn', 'ga-ran-popcorn.jpg'],
  ['Paneer Pasta', 'paneer-pasta.jpg'],
  ['Mì Ý phô mai paneer', 'paneer-pasta.jpg'],
  ['Club Sandwich', 'club-sandwich.jpg'],
  ['Sandwich nhiều tầng', 'club-sandwich.jpg'],
  ['Spaghetti Bolognese', 'spaghetti-bolognese.jpg'],
  ['Mì Ý sốt bò bằm', 'spaghetti-bolognese.jpg'],
  ['Chocolate Cake', 'chocolate-cake.jpg'],
  ['Bánh sô cô la', 'chocolate-cake.jpg'],
  ['Gulab Jamun', 'gulab-jamun.jpg'],
  ['Bánh sữa Gulab Jamun', 'gulab-jamun.jpg'],
  ['Tiramisu', 'tiramisu.jpg'],
  ['Berry Cheesecake', 'berry-cheesecake.jpg'],
  ['Bánh phô mai quả mọng', 'berry-cheesecake.jpg'],
]);

export default function ProductPhoto({ name, image, className }) {
  const photo = photos.get(name);
  if (!image && !photo) return null;

  return (
    <img
      src={image || `${import.meta.env.BASE_URL}product-photos/${photo}`}
      alt=""
      className={className}
      loading="lazy"
      decoding="async"
      draggable={false}
    />
  );
}
