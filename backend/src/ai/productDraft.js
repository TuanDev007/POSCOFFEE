const { check } = require('./settings');
const { normalized } = require('./reports');
const { isVND } = require('../utils/currency');

const clean = value => value.normalize('NFC').trim().replace(/\s+/g, ' ');
const key = value => clean(value).toLowerCase();
const validPrice = price => typeof price === 'number' && isVND(price) && price > 0 && price < 1e11;

function productRequest(message) {
  const source = clean(message).replace(/[.!]+$/, '');
  const q = normalized(source);
  const prefix = q.match(/^(?:(?:ban oi|hay|vui long|nho ban|giup (?:toi|minh)|ban)\s*,?\s+)*(?:them|tao)(?: moi)?(?: (?:giup|cho) (?:toi|minh|anh|chi))?(?: (?:mot|1))?(?: mon| san pham| do uong)?(?: moi)?(?: ten(?: la)?)?[: ]+\s*/);
  if (!prefix || /\?|^(?:vao gio|vao don|ma |danh muc|ban |nhan vien|tai khoan|khuyen mai|voucher|coupon|tang |ca |ghi chu)/.test(q.slice(prefix[0].length))) return null;
  const suffix = q.match(/,?\s+(?:(?:voi )?gia(?: ban)?(?: la)?\s*:?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+)\s*(k|nghin|ngan|vnd|dong|d|₫)?(?:\s+(?:vao (?:menu|thuc don)|nhe|nha|giup (?:toi|minh)))*$/);
  if (!suffix && !/\b(mon|san pham|do uong|menu|thuc don)\b/.test(q)) return null;
  let name = source.slice(prefix[0].length,suffix?.index).replace(/^[“"']|[”"']$/g,'').trim();
  if (!name || name.length > 150 || /[;\n]/.test(name) || /\d+\s*(k|đ|₫)\s+/i.test(name)) return null;
  name = name[0].toUpperCase() + name.slice(1);
  const price = suffix && Number(suffix[1].replace(/[.,]/g,'')) * (['k','ngan','nghin'].includes(suffix[2]) ? 1000 : 1);
  return {name,price:validPrice(price) ? price : null};
}

async function previewProduct(db, organizationId, {name,price}) {
  check(typeof organizationId === 'string' && organizationId, 'Thiếu cơ sở.',403);
  const [categories, products] = await Promise.all([
    db.productCategory.findMany({where:{organizationId,isActive:true},select:{id:true,name:true},orderBy:{name:'asc'}}),
    db.product.findMany({where:{organizationId},select:{name:true,price:true,isActive:true,categoryId:true,unitOfMeasure:true}}),
  ]);
  if (!categories.length) return {text:'Quán chưa có danh mục đang bật. Hãy tạo hoặc bật một danh mục trước khi thêm món.'};
  // Common Vietnamese spelling variants affect suggestions only, never the saved name.
  const tokensFor = text => normalized(clean(text)).replace(/\btr/g,'ch').split(' ');
  const words = tokensFor(name);
  const matches = products.map(p => {
    const tokens = tokensFor(p.name);
    const overlap = words.filter(w => tokens.includes(w)).length;
    return {p,score: overlap / Math.max(words.length,tokens.length)};
  }).filter(m=>m.score >= 0.5).sort((a,b)=>b.score-a.score);
  const closest = matches[0]?.p;
  const category = categories.find(c=>c.id===closest?.categoryId)
    || categories.find(c=>tokensFor(c.name).includes(words[0]));
  const similar = matches.slice(0,4).map(({p})=>({name:p.name,price:Number(p.price),isActive:p.isActive}));
  return {
    text:'Mình đã soạn nháp món mới. ' + (similar.length ? 'Bạn kiểm tra tên để tránh trùng món nhé. ' : '') +
      'Chỉ khi bạn xác nhận, món mới được thêm vào menu.',
    productDraft:{name,price,categoryId:category?.id || '',categories,similar,
      unitOfMeasure:closest?.unitOfMeasure || (/^(tra|ca phe|sua|nuoc|sinh to|matcha)\b/.test(normalized(name)) ? 'ly' : 'cái'),
      tax:5,showOnKds:true},
  };
}

async function createProduct(db, organizationId, body) {
  check(body?.confirmed === true,'Cần xác nhận bản nháp trước khi thêm món.');
  const {categoryId,price,tax,unitOfMeasure,showOnKds} = body;
  const name = typeof body.name === 'string' ? clean(body.name) : '';
  check(name.length >= 2 && name.length <= 150,'Tên món cần từ 2 đến 150 ký tự.');
  check(validPrice(price),'Giá phải là số nguyên đồng lớn hơn 0.');
  check(typeof tax === 'number' && tax >= 0 && tax <= 100,'Thuế phải từ 0 đến 100%.');
  check(typeof unitOfMeasure === 'string' && unitOfMeasure.trim() && unitOfMeasure.length <= 40,'Kiểm tra đơn vị tính.');
  check(typeof showOnKds === 'boolean' && typeof categoryId === 'string' && categoryId,'Chọn danh mục hợp lệ.');
  return db.$transaction(async tx => {
    // Serialize confirmations for this cafe, including retries from a second tab.
    await tx.$queryRaw`SELECT "organizationId" FROM "AiSettings" WHERE "organizationId" = ${organizationId} FOR UPDATE`;
    const category = await tx.productCategory.findFirst({where:{id:categoryId,organizationId,isActive:true},select:{id:true}});
    check(category,'Danh mục không tồn tại hoặc đã tắt.');
    const names = await tx.product.findMany({where:{organizationId},select:{name:true}});
    check(!names.some(p=>key(p.name)===key(name)),'Tên món đã tồn tại trong quán. Hãy sửa tên hoặc kiểm tra món cũ.',409);
    return tx.product.create({data:{organizationId,name,categoryId,price,tax,unitOfMeasure:unitOfMeasure.trim(),showOnKds}});
  });
}

module.exports = {productRequest,previewProduct,createProduct};
