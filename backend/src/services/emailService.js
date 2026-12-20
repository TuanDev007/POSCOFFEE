const { formatVND } = require('./currency');
const nodemailer = require('nodemailer');

/* ── explicit SMTP (more reliable than service:'gmail') ── */
const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 587,
  secure: false,          // STARTTLS on port 587
  auth: {
    user: process.env.EMAIL_USER,
    pass: (process.env.EMAIL_PASS || '').replace(/\s/g, ''), // strip spaces from app-password
  },
  tls: { rejectUnauthorized: false },
  connectionTimeout: 5000, // 5 seconds
  greetingTimeout: 5000,
  socketTimeout: 5000,
});

/* ── verify connection at startup so errors appear in logs ── */
transporter.verify((err) => {
  if (err) console.error('❌ Lỗi kết nối máy chủ email:', err.message);
  else     console.log(`✅ Email đã sẵn sàng, gửi từ ${process.env.EMAIL_USER}`);
});

const sendReceiptEmail = async (to, order) => {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    throw new Error('Máy chủ chưa cấu hình EMAIL_USER và EMAIL_PASS để gửi email.');
  }
  const itemRows = order.lines.map(l => {
    const rate = parseFloat(l.product?.tax || 0);
    const lineTax = parseFloat(l.lineTotal || 0) * (rate / 100);
    const taxText = rate > 0 ? `<br/><span style="font-size:11px;color:#9ca3af">${rate}% thuế: ${formatVND(lineTax)}</span>` : '';
    return `<tr>
      <td style="padding:8px;border-bottom:1px solid #333">${l.product.name}${taxText}</td>
      <td style="padding:8px;border-bottom:1px solid #333;text-align:center">${l.quantity}</td>
      <td style="padding:8px;border-bottom:1px solid #333;text-align:right">${formatVND(l.unitPrice)}</td>
      <td style="padding:8px;border-bottom:1px solid #333;text-align:right">${formatVND(l.lineTotal)}</td>
    </tr>`;
  }).join('');

  const taxBreakdown = {};
  order.lines.forEach(l => {
    const rate = parseFloat(l.product?.tax || 0);
    const lineTotal = parseFloat(l.lineTotal || 0);
    if (!taxBreakdown[rate]) {
      taxBreakdown[rate] = 0;
    }
    taxBreakdown[rate] += lineTotal * (rate / 100);
  });

  const totalPreDiscountTax = Object.values(taxBreakdown).reduce((s, a) => s + a, 0);
  const actualTaxAmount = parseFloat(order.taxAmount);
  const scale = totalPreDiscountTax > 0 ? (actualTaxAmount / totalPreDiscountTax) : 0;

  let cumulativeTax = 0;
  let allocated = 0;
  const taxRows = Object.keys(taxBreakdown).map(Number).sort((a, b) => a - b).map(rate => {
    cumulativeTax += taxBreakdown[rate];
    const rounded = Math.round(cumulativeTax * scale);
    const amount = rounded - allocated;
    allocated = rounded;
    return { rate, amount };
  });

  const taxHtmlRows = taxRows.map(({ rate, amount }) => {
    return `
      <div style="display:flex;justify-content:space-between;margin-bottom:8px">
        <span style="color:#9ca3af">Thuế (${rate}%)</span>
        <span>${formatVND(amount)}</span>
      </div>
    `;
  }).join('');

  const taxTextLines = taxRows.map(({ rate, amount }) => {
    return `Thuế (${rate}%):  ${formatVND(amount)}`;
  });

  const paymentLabel = { CASH: 'Tiền mặt', CARD: 'Thẻ', SPLIT: 'Chia hóa đơn', UPI: 'UPI' }[order.paymentMethod] || 'Chưa xác định';
  const html = `
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;700&display=swap');
    </style>
    <div lang="vi" style="font-family:'Be Vietnam Pro',Arial,sans-serif;max-width:500px;margin:auto;background:#1a1a1a;color:#fff;padding:24px;border-radius:12px">
      <div style="text-align:center;margin-bottom:24px">
        <h1 style="color:#f97316;margin:0">Cafe POS</h1>
        <p style="color:#9ca3af;margin:4px 0">Cảm ơn quý khách đã ghé quán!</p>
      </div>
      <div style="background:#262626;padding:16px;border-radius:8px;margin-bottom:16px">
        <p style="margin:4px 0;color:#9ca3af">Đơn hàng: <span style="color:#fff;font-weight:bold">${order.orderNumber}</span></p>
        <p style="margin:4px 0;color:#9ca3af">Ngày giờ: <span style="color:#fff">${new Date(order.createdAt).toLocaleString('vi-VN')}</span></p>
        ${order.table ? `<p style="margin:4px 0;color:#9ca3af">Bàn: <span style="color:#fff">${order.table.tableNumber}</span></p>` : ''}
      </div>
      <table style="width:100%;border-collapse:collapse">
        <thead>
          <tr style="background:#f97316">
            <th style="padding:10px;text-align:left">Món</th>
            <th style="padding:10px;text-align:center">SL</th>
            <th style="padding:10px;text-align:right">Đơn giá</th>
            <th style="padding:10px;text-align:right">Thành tiền</th>
          </tr>
        </thead>
        <tbody>${itemRows}</tbody>
      </table>
      <div style="margin-top:16px;padding:16px;background:#262626;border-radius:8px">
        <div style="display:flex;justify-content:space-between;margin-bottom:8px">
          <span style="color:#9ca3af">Tạm tính</span>
          <span>${formatVND(order.subtotal)}</span>
        </div>
        ${taxHtmlRows}
        ${parseFloat(order.discountAmount) > 0 ? `
        <div style="display:flex;justify-content:space-between;margin-bottom:8px">
          <span style="color:#9ca3af">Giảm giá</span>
          <span style="color:#10b981">-${formatVND(order.discountAmount)}</span>
        </div>` : ''}
        <div style="display:flex;justify-content:space-between;font-size:18px;font-weight:bold;border-top:1px solid #444;padding-top:12px;margin-top:8px">
          <span>Tổng cộng</span>
          <span style="color:#f97316">${formatVND(order.total)}</span>
        </div>
        <div style="margin-top:8px;color:#9ca3af;font-size:12px">
          Thanh toán: ${paymentLabel}
        </div>
      </div>
      <p style="text-align:center;color:#6b7280;font-size:12px;margin-top:24px">
        Hẹn gặp lại quý khách! | ${process.env.EMAIL_USER}
      </p>
    </div>
  `;

  /* plain-text fallback (improves inbox placement) */
  const text = [
    'Cafe POS — Hóa đơn',
    `Đơn hàng: ${order.orderNumber}`,
    `Ngày giờ: ${new Date(order.createdAt).toLocaleString('vi-VN')}`,
    order.table ? `Bàn: ${order.table.tableNumber}` : '',
    '',
    ...order.lines.map(l => {
      const rate = parseFloat(l.product?.tax || 0);
      const lineTax = parseFloat(l.lineTotal || 0) * (rate / 100);
      const taxSuffix = rate > 0 ? ` (+${rate}% thuế: ${formatVND(lineTax)})` : '';
      return `${l.product.name} x${l.quantity}${taxSuffix}  ${formatVND(l.lineTotal)}`;
    }),
    '',
    `Tạm tính: ${formatVND(order.subtotal)}`,
    ...(Number(order.discountAmount) > 0 ? [`Giảm giá: -${formatVND(order.discountAmount)}`] : []),
    ...taxTextLines,
    `TỔNG CỘNG:    ${formatVND(order.total)}`,
    `Thanh toán: ${paymentLabel}`,
    '',
    'Cảm ơn quý khách đã ghé Cafe POS!',
  ].filter(l => l !== undefined).join('\n');

  const info = await transporter.sendMail({
    from: `"Cafe POS" <${process.env.EMAIL_USER}>`,
    to,
    subject: `Hóa đơn ${order.orderNumber} — ${formatVND(order.total)}`,
    text,
    html,
  });

  console.log(`📧 Đã gửi email đến ${to} — messageId: ${info.messageId}`);
};

module.exports = { sendReceiptEmail };

