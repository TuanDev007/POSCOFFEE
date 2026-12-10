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
  if (err) console.error('❌ Email transporter error:', err.message);
  else     console.log(`✅ Email ready — sending as ${process.env.EMAIL_USER}`);
});

const sendReceiptEmail = async (to, order) => {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    throw new Error('Email credentials (EMAIL_USER / EMAIL_PASS) are not configured on the hosted server.');
  }
  const itemRows = order.lines.map(l => {
    const rate = parseFloat(l.product?.tax || 0);
    const lineTax = parseFloat(l.lineTotal || 0) * (rate / 100);
    const taxText = rate > 0 ? `<br/><span style="font-size:11px;color:#9ca3af">${rate}% Tax: ${formatVND(lineTax)}</span>` : '';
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
        <span style="color:#9ca3af">Tax (${rate}%)</span>
        <span>${formatVND(amount)}</span>
      </div>
    `;
  }).join('');

  const taxTextLines = taxRows.map(({ rate, amount }) => {
    return `Tax (${rate}%):  ${formatVND(amount)}`;
  });

  const html = `
    <div style="font-family:sans-serif;max-width:500px;margin:auto;background:#1a1a1a;color:#fff;padding:24px;border-radius:12px">
      <div style="text-align:center;margin-bottom:24px">
        <h1 style="color:#f97316;margin:0">Cafe POS</h1>
        <p style="color:#9ca3af;margin:4px 0">Thank you for your visit!</p>
      </div>
      <div style="background:#262626;padding:16px;border-radius:8px;margin-bottom:16px">
        <p style="margin:4px 0;color:#9ca3af">Order: <span style="color:#fff;font-weight:bold">${order.orderNumber}</span></p>
        <p style="margin:4px 0;color:#9ca3af">Date: <span style="color:#fff">${new Date(order.createdAt).toLocaleString('en-IN')}</span></p>
        ${order.table ? `<p style="margin:4px 0;color:#9ca3af">Table: <span style="color:#fff">${order.table.tableNumber}</span></p>` : ''}
      </div>
      <table style="width:100%;border-collapse:collapse">
        <thead>
          <tr style="background:#f97316">
            <th style="padding:10px;text-align:left">Item</th>
            <th style="padding:10px;text-align:center">Qty</th>
            <th style="padding:10px;text-align:right">Price</th>
            <th style="padding:10px;text-align:right">Total</th>
          </tr>
        </thead>
        <tbody>${itemRows}</tbody>
      </table>
      <div style="margin-top:16px;padding:16px;background:#262626;border-radius:8px">
        <div style="display:flex;justify-content:space-between;margin-bottom:8px">
          <span style="color:#9ca3af">Subtotal</span>
          <span>${formatVND(order.subtotal)}</span>
        </div>
        ${taxHtmlRows}
        ${parseFloat(order.discountAmount) > 0 ? `
        <div style="display:flex;justify-content:space-between;margin-bottom:8px">
          <span style="color:#9ca3af">Discount</span>
          <span style="color:#10b981">-${formatVND(order.discountAmount)}</span>
        </div>` : ''}
        <div style="display:flex;justify-content:space-between;font-size:18px;font-weight:bold;border-top:1px solid #444;padding-top:12px;margin-top:8px">
          <span>Total</span>
          <span style="color:#f97316">${formatVND(order.total)}</span>
        </div>
        <div style="margin-top:8px;color:#9ca3af;font-size:12px">
          Payment: ${order.paymentMethod || 'N/A'}
        </div>
      </div>
      <p style="text-align:center;color:#6b7280;font-size:12px;margin-top:24px">
        Visit us again! | ${process.env.EMAIL_USER}
      </p>
    </div>
  `;

  /* plain-text fallback (improves inbox placement) */
  const text = [
    'Cafe POS — Receipt',
    `Order: ${order.orderNumber}`,
    `Date: ${new Date(order.createdAt).toLocaleString('en-IN')}`,
    order.table ? `Table: ${order.table.tableNumber}` : '',
    '',
    ...order.lines.map(l => {
      const rate = parseFloat(l.product?.tax || 0);
      const lineTax = parseFloat(l.lineTotal || 0) * (rate / 100);
      const taxSuffix = rate > 0 ? ` (+${rate}% Tax: ${formatVND(lineTax)})` : '';
      return `${l.product.name} x${l.quantity}${taxSuffix}  ${formatVND(l.lineTotal)}`;
    }),
    '',
    `Subtotal: ${formatVND(order.subtotal)}`,
    ...(Number(order.discountAmount) > 0 ? [`Discount: -${formatVND(order.discountAmount)}`] : []),
    ...taxTextLines,
    `TOTAL:    ${formatVND(order.total)}`,
    '',
    'Thank you for visiting Cafe POS!',
  ].filter(l => l !== undefined).join('\n');

  const info = await transporter.sendMail({
    from: `"Cafe POS" <${process.env.EMAIL_USER}>`,
    to,
    subject: `Your receipt for ${order.orderNumber} — ${formatVND(order.total)}`,
    text,
    html,
  });

  console.log(`📧 Email sent to ${to} — messageId: ${info.messageId}`);
};

module.exports = { sendReceiptEmail };

