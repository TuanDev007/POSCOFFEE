const photos = new Map([
  ['Espresso', 'espresso'],
  ['Cappuccino', 'cappuccino'],
  ['Masala Chai', 'masala-chai'],
  ['Cold Coffee', 'cold-coffee'],
  ['Mango Lassi', 'mango-lassi'],
  ['Iced Americano', 'iced-americano'],
  ['Veg Sandwich', 'veg-sandwich'],
  ['Cheese Toast', 'cheese-toast'],
  ['Paneer Pasta', 'paneer-pasta'],
  ['Club Sandwich', 'club-sandwich'],
  ['Chocolate Cake', 'chocolate-cake'],
  ['Gulab Jamun', 'gulab-jamun'],
]);

export default function ProductPhoto({ name, className }) {
  const photo = photos.get(name);
  if (!photo) return null;

  return (
    <img
      src={`${import.meta.env.BASE_URL}product-photos/${photo}.webp`}
      alt=""
      className={className}
      loading="lazy"
      decoding="async"
      draggable={false}
    />
  );
}
