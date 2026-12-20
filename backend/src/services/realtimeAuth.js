const jwt = require('jsonwebtoken');

function attachRealtimeAuth(io, db, { secret = process.env.JWT_SECRET, intervalMs = 15000 } = {}) {
  async function loadUser(claims) {
    const user = await db.user.findUnique({
      where: { id: claims.id },
      select: { id: true, organizationId: true, role: true, isActive: true },
    });
    if (!user?.isActive || !user.organizationId ||
        user.organizationId !== claims.organizationId || user.role !== claims.role ||
        !['ADMIN', 'EMPLOYEE', 'WAITER'].includes(user.role)) {
      throw new Error('Invalid account');
    }
    return user;
  }

  io.use(async (socket, next) => {
    try {
      const claims = jwt.verify(socket.handshake.auth?.token, secret, { algorithms: ['HS256'] });
      if (!claims.id || !claims.organizationId || !Number.isFinite(claims.exp)) throw new Error('Invalid token');
      socket.data.user = await loadUser(claims);
      socket.data.claims = claims;
      next();
    } catch {
      const error = new Error('Phiên kết nối không hợp lệ');
      error.data = { code: 'AUTH_REQUIRED' };
      next(error);
    }
  });

  io.on('connection', socket => {
    const { user, claims } = socket.data;
    // Room membership comes exclusively from the authenticated account.
    socket.join('kds-room-' + user.organizationId);
    socket.join('user-' + user.id);

    const timeout = setTimeout(() => socket.disconnect(true), Math.max(0, Math.min(2147483647, claims.exp * 1000 - Date.now())));
    let checking = false;
    const interval = setInterval(async () => {
      if (checking) return;
      checking = true;
      try {
        await loadUser(claims);
      } catch {
        socket.disconnect(true);
      } finally {
        checking = false;
      }
    }, intervalMs);
    socket.once('disconnect', () => {
      clearTimeout(timeout);
      clearInterval(interval);
    });
  });
}

module.exports = { attachRealtimeAuth };
