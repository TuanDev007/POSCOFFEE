const photos = new Map([
  ['Espresso', 'espresso.webp'],
  ['Cappuccino', 'cappuccino.webp'],
  ['Masala Chai', 'masala-chai.webp'],
  ['Hot Latte', 'hot-latte.jpg'],
  ['Caramel Macchiato', 'caramel-macchiato.jpg'],
  ['Hot Chocolate', 'hot-chocolate.jpg'],
  ['Cold Coffee', 'cold-coffee.webp'],
  ['Iced Americano', 'iced-americano.webp'],
  ['Cà phê sữa đá', 'ca-phe-sua-da.jpg'],
  ['Bạc xỉu', 'bac-xiu.jpg'],
  ['Cà phê muối', 'ca-phe-muoi.jpg'],
  ['Cold Brew Cam Sả', 'cold-brew-cam-sa.jpg'],
  ['Trà đào cam sả', 'tra-dao-cam-sa.jpg'],
  ['Trà vải hoa hồng', 'tra-vai-hoa-hong.jpg'],
  ['Matcha Latte', 'matcha-latte.jpg'],
  ['Trà sữa trân châu', 'tra-sua-tran-chau.jpg'],
  ['Mango Lassi', 'mango-lassi.webp'],
  ['Nước ép cam tươi', 'nuoc-ep-cam-tuoi.jpg'],
  ['Sinh tố bơ', 'sinh-to-bo.jpg'],
  ['Sinh tố dâu tây', 'sinh-to-dau-tay.jpg'],
  ['Veg Sandwich', 'veg-sandwich.webp'],
  ['Cheese Toast', 'cheese-toast.webp'],
  ['Butter Croissant', 'butter-croissant.jpg'],
  ['Khoai tây chiên', 'khoai-tay-chien.jpg'],
  ['Gà rán popcorn', 'ga-ran-popcorn.jpg'],
  ['Paneer Pasta', 'paneer-pasta.webp'],
  ['Club Sandwich', 'club-sandwich.webp'],
  ['Spaghetti Bolognese', 'spaghetti-bolognese.jpg'],
  ['Chocolate Cake', 'chocolate-cake.webp'],
  ['Gulab Jamun', 'gulab-jamun.webp'],
  ['Tiramisu', 'tiramisu.jpg'],
  ['Berry Cheesecake', 'berry-cheesecake.jpg'],
]);

export default function ProductPhoto({ name, className }) {
  const photo = photos.get(name);
  if (!photo) return null;

  return (
    <img
      src={`${import.meta.env.BASE_URL}product-photos/${photo}`}
      alt=""
      className={className}
      loading="lazy"
      decoding="async"
      draggable={false}
    />
  );
}
