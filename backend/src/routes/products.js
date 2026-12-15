const { isVND } = require('../utils/currency');
const router = require('express').Router();
const { PrismaClient } = require('@prisma/client');
const { verifyToken, requireAdmin } = require('../middleware/auth');
const { validate, rules: v } = require('../middleware/validate');
const prisma = new PrismaClient();

const productValidation = validate({
  name:       [v.required, v.minLength(2)],
  categoryId: [v.required],
  price:      [v.required, v.isPositive],
});


router.get('/', verifyToken, async (req, res) => {
  try {
    const products = await prisma.product.findMany({
      where: { isActive: true, organizationId: req.user.organizationId },
      include: { category: true, photo: true },
      orderBy: { name: 'asc' },
    });
    res.json(products);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
  }
});

router.get('/frequently-together/:productId', verifyToken, async (req, res) => {
  try {
    const { productId } = req.params;

    // Verify product belongs to user's organization
    const product = await prisma.product.findFirst({
      where: { id: productId, organizationId: req.user.organizationId }
    });
    if (!product) return res.status(404).json({ error: 'Không tìm thấy sản phẩm' });

    // Find all orders that contain this product for this organization
    const ordersWithProduct = await prisma.orderLine.findMany({
      where: { productId, order: { organizationId: req.user.organizationId } },
      select: { orderId: true },
    });
    const orderIds = ordersWithProduct.map(o => o.orderId);

    if (orderIds.length === 0) return res.json([]);

    // Find other products in those same orders
    const coProducts = await prisma.orderLine.groupBy({
      by: ['productId'],
      where: {
        orderId: { in: orderIds },
        productId: { not: productId },
      },
      _count: { productId: true },
      orderBy: { _count: { productId: 'desc' } },
      take: 3,
    });

    const productIds = coProducts.map(p => p.productId);
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, isActive: true, organizationId: req.user.organizationId },
      include: { category: true },
    });

    // Sort by frequency
    const sorted = productIds
      .map(id => products.find(p => p.id === id))
      .filter(Boolean);

    res.json(sorted);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Đã xảy ra lỗi' });
  }
});

router.post('/', verifyToken, requireAdmin, productValidation, async (req, res) => {
  try {
    const { name, categoryId, price, unitOfMeasure, tax, description, showOnKds } = req.body;
    if (price !== undefined && !isVND(price)) return res.status(400).json({ error: 'Giá phải là số nguyên đồng' });

    let catId = categoryId;
    if (typeof categoryId === 'object' && categoryId?.name) {
      const newCat = await prisma.productCategory.create({
        data: { name: categoryId.name, color: categoryId.color || '#6B7280', organizationId: req.user.organizationId },
      });
      catId = newCat.id;
    } else {
      const cat = await prisma.productCategory.findFirst({
        where: { id: categoryId, organizationId: req.user.organizationId }
      });
      if (!cat) return res.status(404).json({ error: 'Không tìm thấy danh mục' });
    }

    const product = await prisma.product.create({
      data: {
        name: name.trim(),
        categoryId: catId,
        price:         parseFloat(price),
        unitOfMeasure: unitOfMeasure || 'cái',
        tax:           parseFloat(tax) || 0,
        description:   description?.trim() || null,
        showOnKds:     showOnKds !== false,
        organizationId: req.user.organizationId,
      },
      include: { category: true },
    });
    res.status(201).json(product);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
  }
});

router.put('/:id', verifyToken, requireAdmin, async (req, res) => {
  try {
    const { name, categoryId, price, unitOfMeasure, tax, description, showOnKds } = req.body;
    if (price !== undefined && !isVND(price)) return res.status(400).json({ error: 'Giá phải là số nguyên đồng' });
    
    const existing = await prisma.product.findFirst({
      where: { id: req.params.id, organizationId: req.user.organizationId }
    });
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy sản phẩm' });

    if (categoryId) {
      const cat = await prisma.productCategory.findFirst({
        where: { id: categoryId, organizationId: req.user.organizationId }
      });
      if (!cat) return res.status(404).json({ error: 'Không tìm thấy danh mục' });
    }

    const { image } = req.body;
    if (image !== undefined && image !== null) {
      const prefix = 'data:image/jpeg;base64,';
      if (typeof image !== 'string' || image.length > 524288 || !image.startsWith(prefix)) {
        return res.status(400).json({ error: 'Ảnh sản phẩm không hợp lệ hoặc quá lớn' });
      }
      const bytes = Buffer.from(image.slice(prefix.length), 'base64');
      if (bytes.length < 32 || bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9 ||
          prefix + bytes.toString('base64') !== image) {
        return res.status(400).json({ error: 'Dữ liệu ảnh không hợp lệ' });
      }
    }

    const product = await prisma.product.update({
      where: { id: req.params.id, organizationId: req.user.organizationId },
      data: {
        name:          name?.trim(),
        categoryId,
        price:         price !== undefined ? Number(price)  : undefined,
        unitOfMeasure: unitOfMeasure || undefined,
        tax:           tax    ? parseFloat(tax)    : undefined,
        description:   description?.trim() ?? undefined,
        showOnKds,
        photo: image === undefined ? undefined : image === null
          ? { delete: true }
          : { upsert: { create: { image }, update: { image } } },
      },
      include: { category: true, photo: true },
    });
    res.json(product);
  } catch (e) {
    console.error(e);
    if (e.code === 'P2025') return res.status(404).json({ error: 'Không tìm thấy sản phẩm' });
    res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
  }
});

router.delete('/:id', verifyToken, requireAdmin, async (req, res) => {
  try {
    const existing = await prisma.product.findFirst({
      where: { id: req.params.id, organizationId: req.user.organizationId }
    });
    if (!existing) return res.status(404).json({ error: 'Không tìm thấy sản phẩm' });

    await prisma.product.update({ where: { id: req.params.id }, data: { isActive: false } });
    res.json({ message: 'Đã ngừng bán sản phẩm' });
  } catch (e) {
    console.error(e);
    if (e.code === 'P2025') return res.status(404).json({ error: 'Không tìm thấy sản phẩm' });
    res.status(500).json({ error: 'Đã xảy ra lỗi. Vui lòng thử lại.' });
  }
});

module.exports = router;
