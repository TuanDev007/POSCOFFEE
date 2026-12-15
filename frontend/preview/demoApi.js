import {
  categories, coupons, customers, demoUser, floors, paymentMethods, products, promotions, tables, users,
} from './demoData.js'

export { demoUser }

const accessToken = 'cafe-pos-preview'
let token = accessToken
export const setToken = (value) => { token = value }
export const getToken = () => token

// Views share an in-memory data source. The preview establishes no network connections.
export function io() {
  return { on() {}, emit() {}, disconnect() {} }
}

const records = {
  categories, coupons, customers, floors, products, promotions, tables, users,
  'payment-methods': paymentMethods,
}
const orders = []
const ticketStages = new Map()
let nextId = 1000
const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60000).toISOString()
const byId = (collection, id) => collection.find((item) => item.id === id)
const productView = (product) => ({ ...product, category: byId(categories, product.categoryId) })
const openOrder = (order) => ['DRAFT', 'SENT_TO_KITCHEN', 'READY'].includes(order.status)

let session = {
  id: 'demo-session',
  openedAt: minutesAgo(235),
  openedBy: demoUser,
}

function discountAmount({ discountType, discountValue }, subtotal) {
  return discountType === 'PERCENTAGE' ? Math.round(subtotal * discountValue / 100) : Number(discountValue)
}

function applyOrderDetails(order, { lines, tableId, customerIds = [], couponCode = null }) {
  order.lines = lines.map(({ productId, quantity }, index) => {
    const source = byId(products, productId)
    if (!source) throw { error: 'Không tìm thấy món mẫu' }
    const product = productView(source)
    const previous = order.lines?.find((item) => item.productId === productId)
    return {
      id: previous?.id || `${order.id}-line-${productId}-${index + 1}`,
      productId,
      product,
      quantity,
      unitPrice: product.price,
      lineTotal: product.price * quantity,
      kdsStatus: previous?.quantity === quantity ? previous.kdsStatus : 'PENDING',
    }
  })
  order.tableId = tableId || null
  order.table = byId(tables, tableId) || null
  order.customers = customers.filter((customer) => customerIds.includes(customer.id))
  order.couponCode = couponCode
  order.subtotal = order.lines.reduce((sum, line) => sum + line.lineTotal, 0)
  const coupon = coupons.find((item) => item.code === couponCode && item.isActive)
  const activePromotions = promotions.filter((promo) => promo.isActive && (
    promo.applyTo === 'ORDER'
      ? order.subtotal >= promo.minOrderAmount
      : order.lines.some((line) => line.productId === promo.productId && line.quantity >= promo.minQuantity)
  ))
  order.discountAmount = Math.min(order.subtotal, [...activePromotions, ...(coupon ? [coupon] : [])]
    .reduce((sum, promo) => sum + discountAmount(promo, order.subtotal), 0))
  const rawTax = order.lines.reduce((sum, line) => sum + line.lineTotal * line.product.tax / 100, 0)
  const net = order.subtotal - order.discountAmount
  order.taxAmount = order.subtotal ? Math.round(rawTax * net / order.subtotal) : 0
  order.total = net + order.taxAmount
  return order
}

function createOrder(details, status = 'DRAFT', createdAt = minutesAgo(0)) {
  const orderNumber = ++nextId
  const order = {
    id: `order-${orderNumber}`,
    orderNumber: String(orderNumber),
    status,
    createdAt,
    sessionId: details.sessionId || session?.id,
    employeeId: details.employeeId || demoUser.id,
    paymentMethod: status === 'PAID' ? (orderNumber % 3 ? 'CARD' : 'CASH') : null,
  }
  applyOrderDetails(order, details)
  orders.unshift(order)
  return order
}

function seedOrder(status, minutes, tableId, items, stage, customerIds) {
  const lines = items.map(([productNumber, quantity]) => ({ productId: `product-${productNumber}`, quantity }))
  const order = createOrder({ tableId, lines, customerIds }, status, minutesAgo(minutes))
  if (stage) {
    ticketStages.set(order.id, stage)
    if (stage !== 'TO_COOK') order.lines[0].kdsStatus = 'DONE'
    if (stage === 'COMPLETED') order.lines.forEach((line) => { line.kdsStatus = 'DONE' })
  }
  return order
}

for (const [offset, size] of [17, 24, 19, 29, 23, 32, 26].entries()) {
  const daysAgo = 6 - offset
  for (let index = 0; index < size; index++) {
    const soldAt = new Date()
    if (daysAgo > 0) {
      soldAt.setDate(soldAt.getDate() - daysAgo)
      soldAt.setHours(9 + index % 10, index * 11 % 60, 0, 0)
    } else {
      const time = soldAt.getHours() * 60 + soldAt.getMinutes()
      soldAt.setHours(0, Math.max(0, time - (size - index) * 5), 0, 0)
    }
    const lines = [
      { productId: products[(index + daysAgo) % products.length].id, quantity: 1 + index % 3 },
      { productId: products[(index + 5) % products.length].id, quantity: 1 },
    ]
    createOrder({
      lines,
      tableId: index % 3 ? tables[index % tables.length].id : null,
      sessionId: daysAgo ? `past-session-${daysAgo}` : session.id,
      employeeId: users[index % users.length].id,
    }, 'PAID', soldAt.toISOString())
  }
}

seedOrder('CANCELLED', 20, null, [[3, 1]])
seedOrder('READY', 12, 'table-05', [[10, 2], [15, 1]], 'COMPLETED')
seedOrder('SENT_TO_KITCHEN', 8, 'table-01', [[4, 2], [9, 1], [14, 1]], 'PREPARING', ['customer-1'])
seedOrder('SENT_TO_KITCHEN', 6, null, [[2, 1], [16, 1]], 'PREPARING')
seedOrder('PAID', 4, null, [[8, 2], [15, 2]], null, ['customer-2'])
seedOrder('SENT_TO_KITCHEN', 3, 'table-02', [[5, 1], [13, 1], [14, 1]], 'TO_COOK')
seedOrder('SENT_TO_KITCHEN', 1, null, [[7, 2], [11, 1]], 'TO_COOK')
export const demoOrder = structuredClone(seedOrder('DRAFT', 0, 'table-03', [[1, 2], [14, 1]]))

function report(params) {
  const dateKey = (date) => new Date(date).toLocaleDateString('sv-SE')
  const period = params.get('period') || 'today'
  const employeeId = params.get('employeeId')
  const paid = orders.filter((order) => order.status === 'PAID' && (!employeeId || order.employeeId === employeeId))
  const since = new Date()
  if (period === 'week') since.setDate(since.getDate() - 6)
  if (period === 'month') since.setDate(1)
  const from = period === 'custom' ? params.get('from') : dateKey(since)
  const to = period === 'custom' ? params.get('to') : dateKey(new Date())
  const selected = paid.filter(({ createdAt }) => (!from || dateKey(createdAt) >= from) && (!to || dateKey(createdAt) <= to))
  const trendData = Array.from({ length: 7 }, (_, index) => {
    const day = new Date()
    day.setDate(day.getDate() - 6 + index)
    const sold = paid.filter(({ createdAt }) => dateKey(createdAt) === dateKey(day))
    return {
      date: day.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }),
      revenue: sold.reduce((sum, order) => sum + order.total, 0),
      orders: sold.length,
    }
  })
  const revenue = selected.reduce((sum, order) => sum + order.total, 0)
  const soldLines = selected.flatMap((order) => order.lines)
  const byRevenue = (a, b) => b.revenue - a.revenue
  return {
    totalOrders: selected.length,
    revenue,
    avgOrderValue: selected.length ? Math.round(revenue / selected.length) : 0,
    topProducts: products.map(({ id, name }) => {
      const lines = soldLines.filter((line) => line.productId === id)
      return {
        name,
        qty: lines.reduce((sum, line) => sum + line.quantity, 0),
        revenue: lines.reduce((sum, line) => sum + line.lineTotal, 0),
      }
    }).filter(({ qty }) => qty > 0).sort(byRevenue).slice(0, 5),
    topCategories: categories.map(({ id, name, color }) => ({
      name, color,
      revenue: soldLines.filter((line) => line.product.categoryId === id).reduce((sum, line) => sum + line.lineTotal, 0),
    })).filter(({ revenue: amount }) => amount > 0).sort(byRevenue),
    topOrders: [...selected].sort((a, b) => b.total - a.total).slice(0, 5),
    trendData,
  }
}

function tableView(table) {
  return { ...table, orders: orders.filter((order) => order.tableId === table.id && openOrder(order)) }
}

function ticketView(order) {
  return { id: order.id, orderId: order.id, order, createdAt: order.createdAt, stage: ticketStages.get(order.id) }
}

function handleOrder(id, action, details) {
  if (!id) return createOrder(details)
  const order = byId(orders, id)
  if (!order) throw { error: 'Đơn mẫu đã được đặt lại' }
  switch (action) {
    case 'send-kitchen':
      order.status = 'SENT_TO_KITCHEN'
      if (!ticketStages.has(id)) ticketStages.set(id, 'TO_COOK')
      return order
    case 'pay':
      return Object.assign(order, details, { status: 'PAID' })
    case 'cancel':
      order.status = 'CANCELLED'
      return order
    case 'send-receipt':
      throw { error: 'Phiếu mẫu chỉ có thể xem hoặc in trong bản thử' }
    default:
      return applyOrderDetails(order, details)
  }
}

function updateTicket(id, action, itemId, details) {
  const order = byId(orders, id)
  if (action === 'stage') {
    ticketStages.set(id, details.stage)
    order.status = details.stage === 'COMPLETED' ? 'READY' : 'SENT_TO_KITCHEN'
    return ticketView(order)
  }
  const line = byId(order.lines, itemId)
  line.kdsStatus = line.kdsStatus === 'DONE' ? 'PENDING' : 'DONE'
  return line
}

function read([route, id, action], params) {
  switch (route) {
    case 'reports':
      return report(params)
    case 'session': {
      const currentOrders = orders.filter((order) => order.sessionId === session?.id)
      if (id === 'draft-count') return { count: currentOrders.filter((order) => order.status === 'DRAFT').length }
      if (!session) return null
      const paid = currentOrders.filter((order) => order.status === 'PAID')
      return { ...session, lastSaleAmount: paid[0]?.total || 0, totalOrders: currentOrders.length }
    }
    case 'floors':
      return floors.map((floor) => ({ ...floor, tables: tables.filter(({ floorId }) => floorId === floor.id).map(tableView) }))
    case 'tables':
      return tables.map(tableView)
    case 'kds':
      return orders.filter((order) => ticketStages.has(order.id) && openOrder(order)).map(ticketView)
    case 'orders':
      return params.has('sessionId') ? orders.filter((order) => order.sessionId === params.get('sessionId')) : orders
    case 'products':
      if (id === 'frequently-together') return products.filter((product) => product.categoryId === 'bakery' && product.id !== action).slice(0, 2).map(productView)
      return products.filter(({ isActive }) => isActive).map(productView)
    case 'customers': {
      const search = params.get('search')?.trim().toLowerCase() || ''
      return customers.filter((customer) => [customer.name, customer.email, customer.phone].some((part) => part?.toLowerCase().includes(search)))
    }
    default:
      return records[route] || []
  }
}

function write(method, [route, id, action, itemId, lineId], values) {
  if (route === 'auth') {
    if (id === 'logout') return { ok: true }
    return { user: demoUser, accessToken }
  }
  if (route === 'session') {
    if (id === 'close') {
      session = null
      return { ok: true }
    }
    session ||= { id: `session-${++nextId}`, openedAt: minutesAgo(0), openedBy: demoUser }
    return session
  }
  if (route === 'orders') return handleOrder(id, action, values)
  if (route === 'kds') return updateTicket(action, itemId, lineId, values)
  if (route === 'coupons' && id === 'validate') {
    const coupon = coupons.find((item) => item.code === values.code?.trim().toUpperCase() && item.isActive)
    if (!coupon) throw { error: 'Mã giảm giá mẫu không hợp lệ' }
    return coupon
  }
  const collection = records[route]
  if (!collection) throw { error: 'Thao tác chưa có trong bản xem thử' }
  const index = collection.findIndex((item) => item.id === id)
  if (method === 'delete') {
    if (route === 'products') {
      if (index !== -1) collection[index].isActive = false
    } else if (index !== -1) collection.splice(index, 1)
    return { ok: true }
  }
  if (action === 'password') return { ok: true }
  if (action === 'archive' && index !== -1) return Object.assign(collection[index], { isActive: false })
  const fields = { ...values }
  delete fields.password
  if (route === 'products' && typeof fields.categoryId === 'object') {
    fields.categoryId = write('post', ['categories'], fields.categoryId).id
  }
  if (index !== -1) return Object.assign(collection[index], fields)
  const item = { id: `${route}-${++nextId}`, isActive: true, createdAt: minutesAgo(0), ...fields }
  collection.push(item)
  return item
}

async function request(method, path, values = {}) {
  const url = new URL(path, 'https://preview.invalid')
  const segments = url.pathname.split('/').filter(Boolean)
  const response = method === 'get'
    ? read(segments, url.searchParams)
    : write(method, segments, values)
  return structuredClone(response)
}

export default {
  get: (path) => request('get', path),
  post: (path, values) => request('post', path, values),
  put: (path, values) => request('put', path, values),
  patch: (path, values) => request('patch', path, values),
  delete: (path) => request('delete', path),
}
