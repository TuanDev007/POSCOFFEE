const express = require('express');
const { randomUUID } = require('node:crypto');
const { rateLimit } = require('express-rate-limit');
const { PrismaClient } = require('@prisma/client');
const { verifyToken, requireAdmin, requireEmployee } = require('../middleware/auth');
const { changes, visible, credential, update, month, check } = require('../ai/settings');
const { prepare } = require('../ai/assistant');
const { alerts } = require('../ai/reports');
const { models, complete, estimateVnd } = require('../ai/provider');
const { createProduct } = require('../ai/productDraft');
const { confirmations } = require('../ai/adminActions');
const { readMemory, appendMemory, clearMemory } = require('../ai/adminMemory');
const { runPlan } = require('../ai/adminPlan');

function createRouter(db, invoke = complete) {
  const router = express.Router();
  const actions = confirmations(db);
  router.use(verifyToken, async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    check(typeof req.user.id === 'string', 'Phiên đăng nhập không hợp lệ.', 403);
    const user = await db.user.findUnique({ where: { id: req.user.id },
      select: { id: true, role: true, isActive: true, organizationId: true } });
    check(user?.isActive && user.organizationId === req.user.organizationId, 'Tài khoản không còn quyền truy cập.', 403);
    req.user = user;
    next();
  }, requireEmployee, rateLimit({ windowMs: 60000, limit: 40, keyGenerator: req => req.user.id,
    message: { error: 'Vui lòng đợi một phút rồi thử lại.' } }));
  router.post('/ask', express.json({ limit: '5mb' }));
  router.use(express.json({ limit: '12kb' }), async (req, res, next) => {
    const organizationId = req.user.organizationId;
    req.settings = await db.aiSettings.upsert({ where: { organizationId }, create: { organizationId }, update: {} });
    next();
  });

  router.get('/settings', requireAdmin, (req, res) => res.json(visible(req.settings)));
  router.get('/history', requireAdmin, async (req,res) => {
    const {messages} = await readMemory(db,req.user);
    res.json({messages});
  });
  router.delete('/history', requireAdmin, async (req,res) => {
    await clearMemory(db,req.user);
    res.json({messages:[]});
  });
  router.post('/actions',requireAdmin,async (req,res) => {
    res.json(await actions.commit(req.user,req.body));
  });
  router.post('/products', requireAdmin, async (req,res) => {
    const config = visible(req.settings);
    check(config.features.chat && (!config.configured || config.enabled), 'Trợ lý đang tắt.',403);
    const product = await createProduct(db,req.user.organizationId,req.body);
    res.status(201).json(product);
  });
  async function save(req, res) {
    const remove = req.method === 'DELETE';
    const saved = await update(db, req.user, row => ({
      data: remove ? { secret: null, enabled: false } : changes(row, req.body || {}),
      action: remove ? 'Xóa khóa' : 'Cập nhật cấu hình'
    }));
    res.json(visible(saved));
  }
  router.put('/settings', requireAdmin, save);
  router.delete('/settings', requireAdmin, save);
  router.get('/alerts', requireAdmin, async (req, res) => {
    const config = visible(req.settings);
    const active = config.features.alerts && (config.enabled || !config.configured);
    res.json({ alerts: active ? await alerts(db, req.user.organizationId) : [] });
  });

  async function run(req, res) {
    const test = req.path === '/test';
    const body = {...req.body};
    const admin = !test && body.scope === 'admin';
    if (!test && body.scope !== 'pos') check(req.user.role === 'ADMIN', 'Cần quyền quản trị viên.', 403);
    const remember = admin && !body.document && !body.image;
    if (remember) {
      const memory = await readMemory(db,req.user);
      if (!body.history?.length && memory.messages.length) body.history = memory.messages;
      body.summary = memory.summary;
    }
    const task = test ? { system: 'Chỉ trả lời OK.', prompt: 'Kiểm tra kết nối.',
      parse: () => ({ ok: true, text: 'Kết nối thành công.' }) } : await prepare(db, req.settings, body, req.user);
    const emit = task.agent && body.stream === true ? event => {
      if (res.destroyed) return;
      if (!res.headersSent) res.type('application/x-ndjson');
      res.write(JSON.stringify(event) + '\n');
    } : null;
    async function reply(answer) {
      const result = actions.issue(req.user,answer);
      if (remember && result.text && !result.productDraft && !result.actionDraft) {
        try { await appendMemory(db,req.user,body.message,result.text); }
        catch { result.warning = 'Không lưu được hội thoại. Hãy kiểm tra kết nối cơ sở dữ liệu.'; }
      }
      if (!emit) return res.json(result);
      emit({result});
      res.end();
    }
    if (task.local) return reply(task.local);

    const requestId = randomUUID();
    const now = month();
    const provider = test ? body.provider : req.settings.provider;
    check(typeof provider === 'string' && Object.hasOwn(models, provider), 'Nhà cung cấp không hợp lệ.');
    const model = models[provider];
    const action = test ? 'Kiểm tra kết nối' : body.scope === 'pos' ? 'Giỏ nháp' :
      body.document || body.image ? 'Đọc tài liệu' : 'Trợ lý quản lý';
    // One live request per organization prevents concurrent budget overruns.
    const reserve = Math.ceil(estimateVnd(provider, model,
      Buffer.byteLength(task.prompt + task.system) + 64 + (task.image ? 10000 : 0), 4096));
    let key, remaining;
    const deadline = Date.now() + 165000;
    try {
      await update(db, req.user, row => {
        check(test || (row.enabled && row.secret === req.settings.secret &&
          JSON.stringify(row.features) === JSON.stringify(req.settings.features)), 'Cấu hình vừa thay đổi. Hãy thử lại.', 409);
        check(!row.busyUntil || row.busyUntil <= new Date(), 'AI đang xử lý yêu cầu khác. Vui lòng thử lại.', 429);
        const spent = visible(row).spent;
        remaining = row.budget - spent;
        check(spent + reserve <= row.budget, 'Ngân sách AI còn lại không đủ cho lượt này.', 429);
        key = credential(test ? body : {}, row);
        return { data: { month: now, spent, busyUntil: new Date(task.agent ? deadline + 10000 : Date.now() + 60000), requestId } };
      });
    } catch (err) {
      if (err.status === 429 && task.fallback) return reply({ ...task.fallback, warning: err.message });
      throw err;
    }
    let cost = 0, result, usedModel;
    try {
      if (task.agent) {
        result = await runPlan({task, db, user:req.user, key, invoke, remaining, deadline, emit,
          charge(amount, name) { cost += amount; usedModel = name; }});
      } else {
        const output = await invoke({ provider, model, key, system: task.system, prompt: task.prompt, image: task.image });
        cost = Math.ceil(estimateVnd(provider, model, output.inputTokens, output.outputTokens) ?? reserve);
        result = await task.parse(output.text);
      }
    } catch (err) {
      if (task.fallback && err.name === 'ProviderError') return res.json({ ...task.fallback, warning: err.message });
      throw err;
    } finally {
      await update(db, req.user, row => ({
        data: { ...(row.requestId === requestId ? { requestId: null, busyUntil: null } : {}),
          spent: row.spent + (row.month === now ? cost : 0) },
        action: action + (usedModel ? ' · ' + usedModel : '') + (result ? '' : ' (lỗi)'), cost
      }));
    }
    return reply(result);
  }

  router.post('/test', requireAdmin, run);
  router.post('/ask', run);
  router.use((err, req, res, next) => {
    const status = err.statusCode || err.status || 500;
    const error = err.publicMessage || (err.name === 'ProviderError' ? err.message :
      status === 413 ? 'Tệp quá lớn.' : 'Không thể xử lý yêu cầu AI.');
    if (res.headersSent) return res.end(JSON.stringify({error}) + '\n');
    res.status(status).json({ error, ...(status === 403 ? { code: 'AI_DISABLED' } : {}) });
  });
  return router;
}

module.exports = createRouter(new PrismaClient());
module.exports.createRouter = createRouter;
