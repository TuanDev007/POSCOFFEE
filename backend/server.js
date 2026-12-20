const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
require('dotenv').config();
require('./src/config/production').validateProductionEnv(process.env);

const app = express();
const server = http.createServer(app);
const frontendUrl = (process.env.FRONTEND_URL || '').replace(/\/$/, '');
const io = new Server(server, {
  cors: { origin: frontendUrl, credentials: true }
});

app.use(helmet());
app.set('trust proxy', process.env.NODE_ENV === 'production' ? 1 : false);
app.use(cors({ origin: frontendUrl, credentials: true }));
app.put('/api/products/:id', express.json({ limit: '600kb' }));
app.use('/api/ai', require('./src/routes/ai'));
app.post('/api/inventory/invoiceCreate', express.json({ limit: '3mb' }));
app.use(express.json());
app.use(cookieParser());

app.set('io', io);

app.use('/api/auth',           require('./src/routes/auth'));
app.use('/api/inventory', require('./src/routes/inventory'));
app.use('/api/products',       require('./src/routes/products'));
app.use('/api/categories',     require('./src/routes/categories'));
app.use('/api/payment-methods',require('./src/routes/paymentMethods'));
app.use('/api/floors',         require('./src/routes/floors'));
app.use('/api/tables',         require('./src/routes/tables'));
app.use('/api/coupons',        require('./src/routes/coupons'));
app.use('/api/promotions',     require('./src/routes/promotions'));
app.use('/api/users',          require('./src/routes/users'));
app.use('/api/orders',         require('./src/routes/orders'));
app.use('/api/customers',      require('./src/routes/customers'));
app.use('/api/kds',            require('./src/routes/kds'));
app.use('/api/session',        require('./src/routes/session'));
app.use('/api/reports',        require('./src/routes/reports'));

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.get('/api/ready', async (req,res) => {
  try {
    await require('./src/models/db').$queryRaw`SELECT 1 FROM "Organization" LIMIT 1`;
    res.json({ status: 'ok' });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});

/* ── 404 handler ───────────────────────────────────── */
app.use((req, res) => {
  res.status(404).json({ error: `Không tìm thấy đường dẫn: ${req.method} ${req.path}` });
});

/* ── Global error handler ───────────────────────────── */
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(`[LỖI] ${req.method} ${req.path}`, err.code || err.name);
  if (process.env.NODE_ENV !== 'production') console.error(err.stack);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({ error: status >= 500 ? 'Lỗi máy chủ' : 'Yêu cầu không hợp lệ' });
});

require('./src/services/realtimeAuth').attachRealtimeAuth(io, require('./src/models/db'));

server.listen(process.env.PORT || 5000, process.env.LISTEN_HOST || undefined, () => {
  console.log(`Máy chủ Cafe POS đang chạy ở cổng ${process.env.PORT}`);

  // Self-ping mỗi 14 phút to prevent Render free tier spin-down
  if (process.env.NODE_ENV === 'production' && process.env.RENDER_EXTERNAL_URL) {
    const pingUrl = `${process.env.RENDER_EXTERNAL_URL}/api/health`;
    setInterval(async () => {
      try {
        const res = await fetch(pingUrl);
        console.log(`[Tự kiểm tra kết nối] ${new Date().toISOString()} — trạng thái: ${res.status}`);
      } catch (err) {
        console.warn(`[Tự kiểm tra kết nối] Thất bại: ${err.message}`);
      }
    }, 14 * 60 * 1000); // mỗi 14 phút
    console.log(`[Tự kiểm tra kết nối] Đã bật, kiểm tra ${pingUrl} mỗi 14 phút`);
  }
});

module.exports = { io };
