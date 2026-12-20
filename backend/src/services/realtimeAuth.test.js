const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { attachRealtimeAuth } = require('./realtimeAuth');
const { io: connect } = require('../../../frontend/node_modules/socket.io-client');

test('realtime authentication isolates tenants and disconnects revoked accounts', { timeout: 10000 }, async () => {
  const server = createServer();
  const io = new Server(server);
  const users = new Map([
    ['a', { id: 'a', role: 'EMPLOYEE', organizationId: 'A', isActive: true }],
    ['b', { id: 'b', role: 'WAITER', organizationId: 'B', isActive: true }],
  ]);
  const db = { user: { findUnique: async ({ where }) => users.get(where.id) } };
  const secret = randomUUID();
  attachRealtimeAuth(io, db, { secret, intervalMs: 20 });
  const clients = [];
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + server.address().port;
    const sign = (id, extra = {}, expiresIn = 60) => jwt.sign(
      { id, organizationId: users.get(id).organizationId, role: users.get(id).role, ...extra }, secret, { expiresIn }
    );
    function open(token) {
      const socket = connect(url, { autoConnect: false, auth: { token }, reconnection: false, transports: ['websocket'] });
      clients.push(socket);
      socket.connect();
      return socket;
    }
    for (const token of [undefined, 'invalid', sign('a', { organizationId: 'B' }), sign('a', {}, -1)]) {
      const [error] = await once(open(token), 'connect_error');
      assert.equal(error.data.code, 'AUTH_REQUIRED');
    }
    const a = open(sign('a'));
    const b = open(sign('b'));
    await Promise.all([once(a, 'connect'), once(b, 'connect')]);
    assert.equal(io.sockets.adapter.rooms.get('user-a').size, 1);
    assert.equal(io.sockets.adapter.rooms.get('kds-room-B').size, 1);
    a.emit('join-kds', 'B');
    await sleep(30);
    const aMessages = [];
    a.on('ticket-updated', message => aMessages.push(message));
    const received = once(b, 'ticket-updated');
    io.to('kds-room-B').emit('ticket-updated', 'B only');
    assert.deepEqual(await received, ['B only']);
    const own = once(a, 'ticket-updated');
    io.to('kds-room-A').emit('ticket-updated', 'A only');
    assert.deepEqual(await own, ['A only']);
    assert.deepEqual(aMessages, ['A only']);
    assert.equal(io.sockets.adapter.rooms.get('kds-room-B').size, 1);
    const revoked = once(a, 'disconnect');
    users.get('a').isActive = false;
    assert.equal((await revoked)[0], 'io server disconnect');
    const [error] = await once(open(sign('a')), 'connect_error');
    assert.equal(error.data.code, 'AUTH_REQUIRED');
    const expiring = open(sign('b', {}, 2));
    await once(expiring, 'connect');
    await once(expiring, 'disconnect');
    assert.equal(expiring.connected, false);
  } finally {
    clients.forEach(client => client.disconnect());
    await new Promise(resolve => io.close(resolve));
  }
});
