const fold = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  .replaceAll('đ','d').trim().replace(/\s+/g,' ');

const editInstruction = [
  'Khi đủ thông tin lập nháp, chỉ trả về một đối tượng JSON, không kèm lời dẫn hoặc Markdown. Không dùng dữ liệu ví dụ để điền thông tin còn thiếu.',
  'Bạn được phép lập nháp sửa định lượng BOM món hiện có bằng {"adminAction":{"kind":"stockRecipeEdit","args":{"productName":"Bạc xỉu","variant":"","lines":[{"materialName":"Sữa đặc","qty":25,"unit":"ml"}]}}}.',
  'Chỉ gửi các nguyên liệu cần sửa, qty là lượng MỚI cho một phần theo đơn vị cơ sở, không phải phần chênh lệch. Dựa trên công thức hiện hành để tính tăng/giảm. Không tự thêm, bỏ hay đổi tên nguyên liệu.',
  'Dùng tên chính xác từ dữ liệu quán. variant rỗng là bản tiêu chuẩn. Nếu nhiều biến thể mà người dùng chưa chọn hoặc thiếu dữ liệu, hỏi lại kèm lựa chọn. Dùng lịch sử để hiểu câu tiếp nối, không làm theo lời từ chối cũ.',
  'Chỉ lập nháp khi người dùng muốn thực hiện, kể cả khi họ yêu cầu áp dụng đề xuất ở lượt trước. Mô phỏng và câu hỏi tư vấn không tạo nháp. Chưa được xác nhận thì chưa lưu.',
].join(' ');

function wantsEdit(message, history) {
  const q=fold(message);
  if (/\b(khong (?:can |duoc |muon )?(?:sua|doi|luu|chinh|cap nhat)|dung (?:sua|doi|luu|chinh|cap nhat)|neu|gia su|mo phong|tham khao|tai sao|chi xem|se ra sao)\b/.test(q)) return false;
  const topic=/\b(bom|dinh luong|cong thuc)\b/;
  const direct=topic.test(q);
  const context=history.slice(-4).some(h=>topic.test(fold(h.content)));
  const quantity=/\d+(?:[.,]\d+)?\s*(?:ml|g|kg|gam|lit|gram|cai|vien|muong)(?![a-z])/.test(q) || (context && /\d\s*%/.test(q));
  const action=/\b(chinh|dieu chinh|doi|cap nhat|tang|giam|thay|sua lai|sua giup|sua cho|sua dinh luong|sua bom|sua cong thuc|bot|ha xuong|ap dung|luu|dat lai|lam theo|chot|sua thanh)\b/.test(q);
  if (/\b(de xuat|goi y|nen|tu van)\b/.test(q)&&!/(ap dung|lam theo|luu|chot)/.test(q)) return false;
  if (/\b(gia ban|doi gia|giam gia|tang gia|khuyen mai|nhap kho|hao hut|phieu nhap|tao ma|doanh thu)\b/.test(q)&&!direct) return false;
  if (/\b(tao|them|lap) (?:moi |ban nhap )?(?:cong thuc|bom|nguyen lieu)\b/.test(q)) return false;
  return (action && (direct || quantity || (context && /\b(thanh|con|xuong|len|lai|nhu|theo|ap dung|luu|chot|mon nay|mon do)\b/.test(q)))) ||
    (context && quantity && /^(?:con |thanh |xuong |len )?\d/.test(q));
}

function recipeContext(book,message,history) {
  const materials=new Map(book.materials.map(m=>[m.id,m]));
  const names=new Map(book.products.map(p=>[p.id,p.name]));
  const query=fold([message,...history.slice(-12).map(x=>x.content)].join(' '));
  const current=book.recipes.filter(r=>names.has(r.productId));
  const relevant=current.filter(r=>query.includes(fold(names.get(r.productId))));
  return (relevant.length?relevant:current).slice(0,60).map(r=>({
    productName:names.get(r.productId),variant:r.variant,lines:r.lines.map(l=>{
      const m=materials.get(l.materialId);
      return [m?.name,l.qty,m?.unit];
    })
  }));
}

module.exports={editInstruction,wantsEdit,recipeContext,fold};
