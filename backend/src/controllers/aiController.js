const { randomUUID } = require('node:crypto');
const { changes, visible, credential, update, month, check } = require('../services/ai/settings');
const { prepare } = require('../services/ai/assistant');
const { alerts } = require('../services/ai/reports');
const { models, complete, estimateVnd } = require('../services/ai/provider');
const { createProduct } = require('../services/ai/productDraft');
const { confirmations } = require('../services/ai/adminActions');
const { readMemory, appendMemory, clearMemory } = require('../services/ai/adminMemory');
const { meter, usageReport } = require('../services/ai/usage');
const { runPlan } = require('../services/ai/adminPlan');

function createController(db, invoke = complete) {
  const actions = confirmations(db);

  async function save(req, res) {
      const remove = req.method === 'DELETE';
      const saved = await update(db, req.user, row => ({
        data: remove ? { secret: null, enabled: false } : changes(row, req.body || {}),
        action: remove ? 'Xóa khóa' : 'Cập nhật cấu hình'
      }));
      res.json(visible(saved));
    }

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
        if (remember && result.text && !result.productDraft && (!result.actionDraft || ['stockPlan','stockRecipeEdit'].includes(result.actionDraft.kind))) {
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
      const action = test ? 'Kiểm tra kết nối' : body.scope === 'pos' ? (body.serviceQueue ? 'Trợ lý phục vụ' : 'Giỏ nháp') :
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
      const usage = meter();
      const measured = async options => {
        const output = await invoke(options);
        usage.add(output);
        return output;
      };
      let cost = 0, result, usedModel;
      try {
        if (task.agent) {
          result = await runPlan({task, db, user:req.user, key, invoke:measured, remaining, deadline, emit,
            charge(amount, name) { cost += amount; usedModel = name; }});
        } else {
          const output = await measured({ provider, model, key, system: task.system, prompt: task.prompt, image: task.image });
          cost = Math.ceil(estimateVnd(provider, model, output.inputTokens, output.outputTokens) ?? reserve);
          result = await task.parse(output.text);
        }
      } catch (err) {
        if (task.fallback && err.name === 'ProviderError') return res.json({ ...task.fallback, warning: err.message });
        throw err;
      } finally {
        await update(db, req.user, async (row,tx) => {
          const label = action + (result ? '' : ' (lỗi)');
          await tx.aiUsage.create({ data: {
            id: requestId, organizationId: req.user.organizationId, month: now,
            userId: req.user.id, role: req.user.role, action: label, model: usedModel || model,
            ...usage.read(), cost,
          } });
          return {
          data: { ...(row.requestId === requestId ? { requestId: null, busyUntil: null } : {}),
            spent: row.spent + (row.month === now ? cost : 0) },
          action: action + (usedModel ? ' · ' + usedModel : '') + (result ? '' : ' (lỗi)'), cost
          };
        });
      }
      return reply(result);
    }

  const loadUser = async (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      check(typeof req.user.id === 'string', 'Phiên đăng nhập không hợp lệ.', 403);
      const user = await db.user.findUnique({ where: { id: req.user.id },
        select: { id: true, role: true, isActive: true, organizationId: true } });
      check(user?.isActive && user.organizationId === req.user.organizationId, 'Tài khoản không còn quyền truy cập.', 403);
      req.user = user;
      next();
    };

  const loadSettings = async (req, res, next) => {
      const organizationId = req.user.organizationId;
      req.settings = await db.aiSettings.upsert({ where: { organizationId }, create: { organizationId }, update: {} });
      next();
    };

  const getUsage = async (req,res) => {
      res.json(await usageReport(db,req.user.organizationId,req.query));
    };

  const getSettings = (req, res) => res.json(visible(req.settings));

  const getHistory = async (req,res) => {
      const {messages} = await readMemory(db,req.user);
      res.json({messages});
    };

  const deleteHistory = async (req,res) => {
      await clearMemory(db,req.user);
      res.json({messages:[]});
    };

  const postActions = async (req,res) => {
      const result=await actions.commit(req.user,req.body);
      if (['stockPlan','stockRecipeEdit'].includes(req.body.kind)) {
        try { await appendMemory(db,req.user,'Xác nhận bản nháp kho và BOM',result.text); }
        catch { result.warning='Đã lưu kho nhưng chưa lưu được lịch sử chat.'; }
      }
      res.json(result);
    };

  const postProducts = async (req,res) => {
      const config = visible(req.settings);
      check(config.features.chat && (!config.configured || config.enabled), 'Trợ lý đang tắt.',403);
      const product = await createProduct(db,req.user.organizationId,req.body);
      res.status(201).json(product);
    };

  const getAlerts = async (req, res) => {
      const config = visible(req.settings);
      const active = config.features.alerts && (config.enabled || !config.configured);
      res.json({ alerts: active ? await alerts(db, req.user.organizationId) : [] });
    };

  const handleError = (err, req, res, next) => {
      const status = err.statusCode || err.status || 500;
      const error = err.publicMessage || (err.name === 'ProviderError' ? err.message :
        status === 413 ? 'Tệp quá lớn.' : 'Không thể xử lý yêu cầu AI.');
      if (res.headersSent) return res.end(JSON.stringify({error}) + '\n');
      res.status(status).json({ error, ...(status === 403 ? { code: 'AI_DISABLED' } : {}) });
    };

  const previewMarket = async (req,res) => {
    const config=visible(req.settings);
    check(config.features.reports && config.features.chat && (!config.configured || config.enabled),'Quyền trợ lý kho đang tắt.',403);
    const result=await require('../services/ai/marketDraft').preview(db,req.user.organizationId,req.body);
    res.json(actions.issue(req.user,result));
  };
  return { loadUser, loadSettings, getUsage, getSettings, getHistory, deleteHistory, postActions, postProducts, save, getAlerts, run, handleError, previewMarket };
}

module.exports = createController;
