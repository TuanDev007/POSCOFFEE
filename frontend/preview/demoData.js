export const demoUser = {
  id: 'staff-1',
  role: 'ADMIN',
  name: 'Minh Anh',
  email: 'minhanh@example.com',
  organizationId: 'moc-cafe',
  organizationName: 'Mộc Café',
  isActive: true,
  createdAt: '2026-10-05T09:00:00+07:00',
}

export const categories = [
  { id: 'coffee', name: 'Cà phê', color: '#D9A770' },
  { id: 'tea', name: 'Trà và matcha', color: '#83BCA3' },
  { id: 'fruit', name: 'Nước ép và sinh tố', color: '#EF9E94' },
  { id: 'bakery', name: 'Bánh và món nhẹ', color: '#AF9ACF' },
]

export const products = [
  ['Cà phê sữa đá', 'coffee', 39000],
  ['Bạc xỉu', 'coffee', 42000],
  ['Cà phê muối', 'coffee', 45000],
  ['Cappuccino', 'coffee', 55000],
  ['Latte nóng', 'coffee', 55000],
  ['Macchiato caramel', 'coffee', 59000],
  ['Cà phê ủ lạnh cam sả', 'coffee', 59000],
  ['Trà đào cam sả', 'tea', 49000],
  ['Trà vải hoa hồng', 'tea', 49000],
  ['Latte matcha', 'tea', 59000],
  ['Nước ép cam tươi', 'fruit', 49000],
  ['Sinh tố bơ', 'fruit', 55000],
  ['Sinh tố dâu tây', 'fruit', 59000],
  ['Bánh sừng bò bơ', 'bakery', 46000],
  ['Tiramisu', 'bakery', 62000],
  ['Bánh phô mai quả mọng', 'bakery', 65000],
].map(([name, categoryId, price], index) => ({
  id: `product-${index + 1}`,
  name,
  categoryId,
  price,
  tax: 0,
  unitOfMeasure: categoryId === 'bakery' ? 'phần' : 'ly',
  showOnKds: true,
  isActive: true,
}))

export const customers = [
  ['Khánh Linh', 'khanhlinh'],
  ['Hoàng Nam', 'hoangnam'],
  ['Thảo Vy', 'thaovy'],
  ['Gia Hân', 'giahan'],
  ['Đức Minh', 'ducminh'],
].map(([name, email], index) => ({
  id: `customer-${index + 1}`,
  name,
  email: `${email}@example.com`,
  phone: '',
}))

export const floors = [
  { id: 'ground', name: 'Tầng trệt' },
  { id: 'upstairs', name: 'Tầng 1' },
]

export const tables = [
  ['01', 'ground', 2, 'circle', 2, 2],
  ['02', 'ground', 4, 'square', 8, 2],
  ['03', 'ground', 2, 'circle', 15, 2],
  ['04', 'ground', 4, 'square', 2, 8],
  ['05', 'ground', 4, 'square', 8, 8],
  ['06', 'ground', 6, 'rectangle_h', 15, 8],
  ['07', 'upstairs', 2, 'circle', 2, 3],
  ['08', 'upstairs', 6, 'rectangle_h', 9, 3],
].map(([tableNumber, floorId, seats, shape, x, y]) => ({
  id: `table-${tableNumber}`, tableNumber, floorId, seats, shape, x, y, isActive: true,
}))

export const users = [
  demoUser,
  { id: 'staff-2', name: 'Hà My', email: 'hamy@example.com', role: 'EMPLOYEE', isActive: true, createdAt: '2026-10-12T08:00:00+07:00' },
  { id: 'staff-3', name: 'Tuấn Kiệt', email: 'tuankiet@example.com', role: 'EMPLOYEE', isActive: true, createdAt: '2026-11-02T09:00:00+07:00' },
]

export const paymentMethods = [
  { id: 'cash', name: 'CASH', isEnabled: true },
  { id: 'card', name: 'CARD', isEnabled: true },
  { id: 'upi', name: 'UPI', isEnabled: false },
]

export const coupons = [
  { id: 'welcome', code: 'MOCCAFE10', discountType: 'PERCENTAGE', discountValue: 10, isActive: true },
  { id: 'weekday', code: 'NGAYMOI', discountType: 'FIXED', discountValue: 15000, isActive: true },
  { id: 'old', code: 'CUOITUAN', discountType: 'PERCENTAGE', discountValue: 15, isActive: false },
]

export const promotions = [
  {
    id: 'combo',
    name: 'Ưu đãi hóa đơn từ 200.000 ₫',
    applyTo: 'ORDER',
    minOrderAmount: 200000,
    discountType: 'FIXED',
    discountValue: 20000,
    isActive: true,
  },
]
