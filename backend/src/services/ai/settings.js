const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { models } = require('./provider');

const defaults = { chat: true, reports: true, documents: true, pos: true, alerts: true };
const month = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 7);
function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { publicMessage: message, status });
}

function master(create) {
  let key = process.env.AI_MASTER_KEY;
  if (!key && process.env.NODE_ENV !== 'production') {
    const filename = path.resolve(__dirname, '../../../.env.ai.local');
    if (create && !fs.existsSync(filename)) {
      try {
        fs.writeFileSync(filename, crypto.randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
      }
    }
    if (fs.existsSync(filename)) key = fs.readFileSync(filename, 'utf8').trim();
  }
  check(/^[0-9a-f]{64}$/i.test(key || ''), 'Cần cấu hình AI_MASTER_KEY gồm 64 ký tự hex trên máy chủ.', 503);
  return Buffer.from(key, 'hex');
}

function seal(key, org, provider) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', master(true), iv);
  cipher.setAAD(Buffer.from(org + ':' + provider));
  const data = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

function credential(body, row) {
  const provider = body.provider ?? row.provider;
  check(typeof provider === 'string' && Object.hasOwn(models, provider), 'Nhà cung cấp không hợp lệ.');
  if (body.key) {
    check(typeof body.key === 'string' && /^[!-~]{8,512}$/.test(body.key.trim()), 'Khóa API không hợp lệ.');
    check(provider !== 'mirai' || body.key.trim().startsWith('sk-'), 'Hãy đổi mã trên MiraiAPI rồi nhập khóa sk-, không nhập mã redeem.');
    return body.key.trim();
  }
  check(row.secret && row.provider === provider, 'Cần nhập khóa cho nhà cung cấp đã chọn.');
  const data = Buffer.from(row.secret, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', master(false), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  decipher.setAAD(Buffer.from(row.organizationId + ':' + provider));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
}

function visible(row) {
  const { enabled, provider, budget, audit } = row;
  return { enabled, provider, budget, audit, configured: !!row.secret, models, model: models[provider],
    features: { ...defaults, ...row.features }, spent: row.month === month() ? row.spent : 0 };
}

function changes(row, body) {
  const { enabled, budget, provider, features } = body;
  check(typeof enabled === 'boolean' && Number.isInteger(budget) && budget > 0 && budget <= 1e9,
    'Ngân sách cần là số nguyên từ 1 đến 1 tỷ đồng.');
  check(typeof provider === 'string' && Object.hasOwn(models, provider), 'Nhà cung cấp không hợp lệ.');
  check(features && Object.keys(defaults).every(k => typeof features[k] === 'boolean'), 'Thiếu cài đặt chức năng.');
  const secret = body.key ? seal(credential(body, row), row.organizationId, provider) : row.secret;
  check(!row.secret || provider === row.provider || body.key, 'Đổi nhà cung cấp cần nhập khóa mới.');
  check(!enabled || secret, 'Nhập khóa API trước khi bật AI.');
  return { enabled, provider, secret, budget,
    features: Object.fromEntries(Object.keys(defaults).map(k => [k, features[k]])) };
}

// Lock only while reading/updating one tenant. Never hold a DB transaction during network I/O.
async function update(db, user, edit) {
  const organizationId = user.organizationId;
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT "organizationId" FROM "AiSettings" WHERE "organizationId" = ${organizationId} FOR UPDATE`;
    const where = { organizationId };
    const row = await tx.aiSettings.findUniqueOrThrow({ where });
    const { data, action, cost = 0 } = await edit(row,tx);
    if (action) {
      const entry = { at: new Date().toISOString(), userId: user.id, action, cost };
      data.audit = [entry, ...row.audit].slice(0, 100);
    }
    return tx.aiSettings.update({ where, data });
  });
}

module.exports = { check, credential, visible, changes, update, month };
