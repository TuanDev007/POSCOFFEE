import { useEffect, useState } from 'react';
import api from '../../api/client';
import { formatVND } from '../../utils/currency';

const PROVIDERS = { openai: 'OpenAI', deepseek: 'DeepSeek', gemini: 'Google Gemini', mirai: 'MiraiAPI', hhtech: 'HHTech' };
const FEATURES = {
  pos: 'Trợ lý gọi món và phục vụ',
  chat: 'Hội thoại quản trị',
  reports: 'Phân tích doanh thu',
  documents: 'Phân tích ảnh và tài liệu',
  alerts: 'Cảnh báo vận hành',
};
const ACTIONS = { ask: 'Trò chuyện', test: 'Kiểm tra kết nối', admin: 'Trợ lý quản trị', pos: 'Trợ lý gọi món' };
const dateFormatter = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const field = 'w-full min-h-11 rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-600';
const button = 'min-h-11 rounded-xl border-2 border-slate-800 px-4 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50';

export default function AiSettings() {
  const [config, setConfig] = useState(null);
  const [draft, setDraft] = useState(null);
  const [key, setKey] = useState('');
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    api.get('/ai/settings', { signal: request.signal }).then((data) => {
      setConfig(data);
      const requested = new URLSearchParams(window.location.search).get('provider');
      const selectGateway = requested === 'hhtech' || (requested === 'mirai' && !data.configured);
      setDraft(selectGateway && data.models?.[requested] ? { ...data, provider: requested } : data);
    }).catch((error) => {
      if (!request.signal.aborted) setStatus({ error: error.error || 'Không tải được cài đặt AI.' });
    });
    return () => request.abort();
  }, [loadAttempt]);

  function patch(values) {
    setStatus(null);
    setDraft((previous) => ({ ...previous, ...values }));
  }

  async function run(action) {
    if (busy) return;
    setBusy(action);
    setStatus(null);
    try {
      if (action === 'test' || action === 'activate') {
        await api.post('/ai/test', { provider: draft.provider, ...(key.trim() && { key: key.trim() }) }, { timeout: 40000 });
      }
      if (action === 'test') {
        const refreshed = await api.get('/ai/settings').catch(() => null);
        if (refreshed) setConfig(refreshed);
        setStatus({ success: 'Kết nối thành công.' });
        return;
      }
      const data = action === 'delete'
        ? await api.delete('/ai/settings')
        : await api.put('/ai/settings', {
          enabled: action === 'activate' || draft.enabled,
          provider: draft.provider,
          budget: Number(draft.budget),
          features: draft.features,
          ...(key.trim() && { key: key.trim() }),
        });
      setKey('');
      setConfirmDelete(false);
      setConfig(data);
      setDraft(data);
      setStatus({ success: action === 'delete' ? 'Đã xóa khóa API.' :
        action === 'activate' ? `Đã kết nối và bật ${PROVIDERS[data.provider]}. Mở Trợ lý quản trị để dùng thử.` : 'Đã lưu cài đặt AI.' });
    } catch (error) {
      setStatus({ error: error.error || 'Yêu cầu chưa hoàn tất. Vui lòng thử lại.' });
    } finally {
      setBusy('');
    }
  }

  if (!draft) {
    return status?.error ? (
      <div className="space-y-3">
        <p role="alert">{status.error}</p>
        <button type="button" className={button} onClick={() => { setStatus(null); setLoadAttempt((value) => value + 1); }}>Thử lại</button>
      </div>
    ) : <p role="status">Đang tải cài đặt AI…</p>;
  }

  const usingSavedKey = config.configured && config.provider === draft.provider;
  const mirai = draft.provider === 'mirai';
  const hhtech = draft.provider === 'hhtech';
  const gateway = mirai || hhtech;
  const activate = gateway && Boolean(key.trim());
  const needsKey = !usingSavedKey && !key.trim() && (gateway || config.configured);
  const percent = config.budget > 0 ? Math.min(100, Math.round(100 * config.spent / config.budget)) : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-24 text-slate-800">
      <header>
        <h1 className="text-2xl font-extrabold sm:text-3xl">Cài đặt AI</h1>
        <p className="mt-1 text-sm text-slate-600">Kết nối nhà cung cấp để bật trợ lý, phân tích báo cáo và hỗ trợ gọi món.</p>
      </header>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <form className="min-w-0 space-y-5 rounded-2xl border-2 border-slate-800 bg-white p-4 shadow-pop-sm sm:p-6" onSubmit={(event) => { event.preventDefault(); run(activate ? 'activate' : 'save'); }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold">Kết nối</h2>
            <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-800">
              {config.configured ? `${PROVIDERS[config.provider]} · ${config.enabled ? 'Đang bật' : 'Đang tắt'}` : 'Chưa có khóa API'}
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-semibold">
              <span>Nhà cung cấp</span>
              <select value={draft.provider} className={field} disabled={Boolean(busy)} onChange={(event) => { setKey(''); setConfirmDelete(false); patch({ provider: event.target.value }); }}>
                {Object.entries(draft.models || {}).map(([provider, model]) => (
                  <option key={provider} value={provider}>{PROVIDERS[provider] || provider} · {model}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-sm font-semibold">
              <span>Ngân sách tháng (đ)</span>
              <input type="number" min="1" max="1000000000" step="1" required className={field} value={draft.budget} disabled={Boolean(busy)} onChange={(event) => patch({ budget: event.target.value })} />
            </label>
          </div>
          {hhtech && (
            <div className="space-y-2 rounded-xl bg-violet-50 p-4 text-sm leading-5 text-violet-950">
              <p className="font-bold">HHTech · Claude Opus 5.5</p>
              <p>Dán khóa do HHTech cấp rồi chọn Kiểm tra và bật. Lượt kiểm tra chỉ gửi câu thử ngắn và có thể tốn credit.</p>
              {config.configured && <p className="font-semibold">Sau khi kiểm tra thành công, khóa mới sẽ thay khóa {PROVIDERS[config.provider]} đang lưu.</p>}
              <p>Khi bật, yêu cầu và dữ liệu liên quan sẽ đi qua hhtechapi.net. Chỉ gửi nội dung bạn được phép chia sẻ.</p>
              <div className="flex flex-wrap gap-x-5 font-semibold underline">
                <a className="py-2" href="https://hhtechapi.net/portal/#/keys" target="_blank" rel="noreferrer">Lấy khóa HHTech</a>
                <a className="py-2" href="https://hhtechapi.net/portal/#/models" target="_blank" rel="noreferrer">Xem bảng giá</a>
              </div>
            </div>
          )}
          {mirai && (
            <div className="space-y-2 rounded-xl bg-violet-50 p-4 text-sm leading-5 text-violet-950">
              <p className="font-bold">Dùng thử MiraiAPI · Claude Sonnet 5</p>
              <p>Đổi mã trên MiraiAPI, dán khóa sk- rồi chọn Kiểm tra và bật. Máy chủ đã đặt sẵn địa chỉ api.miraiapi.com.</p>
              <p>Lượt kiểm tra dùng một ít quota. Khi bật, yêu cầu và dữ liệu liên quan sẽ gửi qua MiraiAPI. Hãy thử với dữ liệu mẫu.</p>
              {config.configured && <p className="font-semibold">Kích hoạt khóa mới sẽ thay khóa đang lưu của cơ sở.</p>}
              <div className="flex flex-wrap gap-x-5 font-semibold underline">
                <a className="py-2" href="https://miraiapi.com/usage/#redeem" target="_blank" rel="noreferrer">Đổi mã</a>
                <a className="py-2" href="https://miraiapi.com/usage/#check" target="_blank" rel="noreferrer">Xem quota và hạn dùng</a>
              </div>
            </div>
          )}
          <label className="block space-y-1 text-sm font-semibold">
            <span>Khóa API</span>
            <input type="password" className={field} value={key} disabled={Boolean(busy)} onChange={(event) => { setStatus(null); setKey(event.target.value); }} placeholder={usingSavedKey ? 'Đã lưu. Nhập khóa mới để thay thế.' : 'Dán khóa từ nhà cung cấp'} autoComplete="new-password" spellCheck={false} />
          </label>
          {!activate && <label className="flex min-h-11 items-center gap-3 rounded-xl bg-violet-50 px-3 text-sm font-bold text-violet-950">
            <input type="checkbox" className="size-5 accent-violet-700" checked={draft.enabled} disabled={Boolean(busy)} onChange={(event) => patch({ enabled: event.target.checked })} />
            Bật kết nối AI
          </label>}
          <fieldset disabled={Boolean(busy)} className="grid gap-x-4 sm:grid-cols-2">
            <legend className="mb-1 text-sm font-extrabold">Tính năng</legend>
            {Object.entries(FEATURES).map(([feature, label]) => (
              <label className="flex min-h-11 items-center gap-2 text-sm" key={feature}>
                <input type="checkbox" className="size-5 shrink-0 accent-violet-700" checked={Boolean(draft.features?.[feature])} onChange={(event) => patch({ features: { ...draft.features, [feature]: event.target.checked } })} />
                {label}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={`${button} bg-violet-700 text-white`} disabled={Boolean(busy) || needsKey}>
              {busy === 'activate' ? 'Đang kiểm tra…' : activate || (gateway && !usingSavedKey) ? 'Kiểm tra và bật' : busy === 'save' ? 'Đang lưu…' : 'Lưu cài đặt'}
            </button>
            <button type="button" className={button} disabled={Boolean(busy) || (!usingSavedKey && !key.trim())} onClick={() => run('test')}>{busy === 'test' ? 'Đang kiểm tra…' : 'Kiểm tra kết nối'}</button>
            {usingSavedKey && !confirmDelete && <button type="button" className="min-h-11 px-3 text-sm font-bold text-red-700" disabled={Boolean(busy)} onClick={() => setConfirmDelete(true)}>Xóa khóa</button>}
          </div>
          {confirmDelete && (
            <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3">
              <p className="text-sm text-red-950">Xóa khóa sẽ ngắt kết nối với nhà cung cấp hiện tại.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`${button} text-red-700`} disabled={Boolean(busy)} onClick={() => run('delete')}>Xác nhận xóa khóa</button>
                <button type="button" className="min-h-11 px-3 text-sm font-bold" disabled={Boolean(busy)} onClick={() => setConfirmDelete(false)}>Quay lại</button>
              </div>
            </div>
          )}
          {status?.error && <p role="alert" className="break-words text-sm font-semibold text-red-700">{status.error}</p>}
          {status?.success && <p role="status" className="text-sm font-semibold text-emerald-800">{status.success}</p>}
        </form>
        <div className="min-w-0 space-y-5">
          <section className="rounded-2xl border-2 border-slate-800 bg-violet-50 p-4 shadow-pop-sm sm:p-6">
            <h2 className="text-lg font-extrabold">Chi phí AI tháng này</h2>
            {hhtech && <p className="mt-2 text-xs leading-5 text-slate-700">Ước tính theo giá gộp 2.000 credit / 1 triệu token. Xem số dư thực tế trên HHTech.</p>}
            {mirai && <p className="mt-2 text-xs leading-5 text-slate-700">Quy đổi theo gói 22.000đ / 10M quota, Sonnet 5 × 0,8. Số dư và hạn một ngày do MiraiAPI quản lý.</p>}
            <p className="mt-3 text-2xl font-extrabold">{formatVND(config.spent)}</p>
            <p className="text-xs text-slate-600">Ước tính theo mức sử dụng · Ngân sách {formatVND(config.budget)}</p>
            <progress className="mt-3 h-3 w-full accent-violet-700" value={percent} max={100} aria-label="Tỷ lệ ngân sách đã dùng" />
            {percent >= 80 && <p role="alert" className="mt-2 text-sm font-semibold text-amber-900">Đã dùng khoảng {percent}% ngân sách tháng. Lượt gọi vượt dự toán sẽ bị chặn.</p>}
          </section>
          <section className="rounded-2xl border-2 border-slate-200 bg-white p-4 sm:p-6">
            <h2 className="mb-3 text-lg font-extrabold">Hoạt động gần đây</h2>
            {config.audit?.length ? (
              <ul className="divide-y divide-slate-100">
                {config.audit.slice(0, 10).map((item, index) => (
                  <li key={`${item.at}-${item.userId}-${index}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="break-words font-semibold">{ACTIONS[item.action] || item.action}</p>
                      {item.at && <time className="text-xs text-slate-600" dateTime={item.at}>{dateFormatter.format(new Date(item.at))}</time>}
                    </div>
                    <span className="shrink-0 tabular-nums">{item.cost == null ? '—' : formatVND(item.cost)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-600">Chưa có hoạt động AI.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
