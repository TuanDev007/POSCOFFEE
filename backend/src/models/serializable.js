const { setTimeout: delay } = require('node:timers/promises');

function rolledBackByConflict(error) {
  // Prisma reports conflicts on raw SELECT FOR UPDATE as P2010 with a SQLSTATE.
  return error.code === 'P2034' ||
    (error.code === 'P2010' && ['40001', '40P01'].includes(error.meta?.code));
}

// Keep socket notifications and other external effects outside this callback.
async function serializable(db, work) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.$transaction(work, { isolationLevel: 'Serializable' });
    } catch (error) {
      if (!rolledBackByConflict(error)) throw error;
      if (attempt >= 3) {
        const message = 'Đơn hàng hoặc tồn kho vừa thay đổi. Vui lòng kiểm tra lại và thử lại.';
        throw Object.assign(new Error(message), { status: 409, publicMessage: message, cause: error });
      }
      await delay(15 * attempt + Math.floor(Math.random() * 20));
    }
  }
}

module.exports = serializable;
