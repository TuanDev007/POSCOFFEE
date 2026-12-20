/* Lucian UX/UI Prompt #215 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#215 */
import { useEffect, useRef, useState } from 'react';
import { Bell, Paperclip, Send, Sparkles, Trash2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../../api/client';
import { formatVND } from '../../utils/currency';
import ProductDraft from './ProductDraft';
import ActionDraft from './ActionDraft';
import AiMessage from './AiMessage';
import { readChatError, readChatResponse } from './chatResponse';
import './AiCopilot.css';

const QUICK_QUESTIONS = ['Doanh thu hôm nay', 'Biểu đồ doanh thu 7 ngày qua'];
const MAX_DOCUMENT_LENGTH = 24000;
const MAX_QUESTION_LENGTH = 20000;
const REQUEST_TIMEOUT = 200000;
const MAX_FILE_SIZE = 3 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png'];
const numberFormatter = new Intl.NumberFormat('vi-VN');
const passwordMention = /\b(mat khau|password|passwd|pass|mk)\b/;
const emailMention = /\b[^\s@]+@[^\s@]+\.[^\s@]+\b/;

function hasPasswordMention(message) {
  const normalized = message.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
  return passwordMention.test(normalized);
}

function recentContext(messages) {
  const history = [];
  let remaining = 48000;
  for (let i = messages.length - 1; i >= 0 && history.length < 40; i--) {
    const { role, failed, privateTurn, content } = messages[i];
    if (failed || privateTurn || !content || (role !== 'user' && role !== 'assistant') ||
      emailMention.test(content) || hasPasswordMention(content)) continue;
    if (content.length > remaining) break;
    history.unshift({ role, content });
    remaining -= content.length;
  }
  return history;
}

async function readAttachment(file) {
  if (file.size > MAX_FILE_SIZE) throw new Error('Tệp vượt quá 3 MB.');
  if (IMAGE_TYPES.includes(file.type)) {
    const image = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Không đọc được ảnh.'));
      reader.readAsDataURL(file);
    });
    return { name: file.name, image };
  }
  let content;
  if (/\.xlsx$/i.test(file.name)) {
    const [{ read, utils }, bytes] = await Promise.all([import('xlsx'), file.arrayBuffer()]);
    const workbook = read(bytes, { type: 'array', sheetRows: 1500 });
    content = workbook.SheetNames.map((name) => {
      const sheet = workbook.Sheets[name];
      if (sheet['!fullref'] && utils.decode_range(sheet['!fullref']).e.r >= 1500) {
        throw new Error('Mỗi trang tính cần có tối đa 1.500 hàng.');
      }
      return `${name}\n${utils.sheet_to_csv(sheet)}`;
    }).join('\n\n');
  } else if (/\.(txt|csv)$/i.test(file.name)) {
    content = await file.text();
  } else {
    throw new Error('Chọn ảnh JPG, PNG hoặc tệp XLSX, CSV, TXT.');
  }
  if (!content.trim()) throw new Error('Tệp không có nội dung để phân tích.');
  const document = `Tệp ${file.name}\n${content}`;
  if (document.length > MAX_DOCUMENT_LENGTH) throw new Error('Nội dung tệp vượt quá 24.000 ký tự. Hãy chia thành các tệp nhỏ hơn.');
  return { name: file.name, document };
}

function ReportChart({ chart, unit }) {
  const data = chart.filter(({ value }) => Number.isFinite(Number(value)) && Number(value) >= 0);
  if (!data.length) return null;
  const maxValue = Math.max(1, ...data.map(({ value }) => Number(value)));

  return (
    <figure className="mt-3 w-full overflow-hidden rounded-xl bg-white p-3 text-slate-800">
      <figcaption className="mb-2 text-xs font-bold">{unit === 'đ' ? 'Doanh thu theo kỳ' : 'Biểu đồ báo cáo'}</figcaption>
      <ul className="space-y-2">
        {data.map(({ label, value }, index) => (
          <li key={`${label}-${index}`} className="text-xs">
            <div className="flex flex-wrap justify-between gap-x-2">
              <span className="break-words">{label}</span>
              <span className="font-semibold tabular-nums">{unit === 'đ' ? formatVND(value) : `${numberFormatter.format(value)} ${unit || ''}`}</span>
            </div>
            <div aria-hidden="true" className="mt-1 h-1.5 overflow-hidden rounded-full bg-violet-100">
              <div className="h-full rounded-full bg-violet-600" style={{ width: `${Number(value) / maxValue * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export default function AiCopilot({ open, onOpenChange }) {
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [busy, setBusy] = useState('');
  const [historyReady, setHistoryReady] = useState(false);
  const [progress, setProgress] = useState('');
  const [partial, setPartial] = useState('');
  const [productDraft, setProductDraft] = useState(null);
  const [actionDraft, setActionDraft] = useState(null);
  const [productError, setProductError] = useState('');
  const draftSequence = useRef(0);
  const savingProduct = useRef(false);
  const [error, setError] = useState('');
  const launcher = useRef(null);
  const transcript = useRef(null);
  const composer = useRef(null);

  useEffect(() => {
    if (open && transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [messages, busy, error, open, partial, progress]);

  useEffect(() => {
    if (open) composer.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open || historyReady) return;
    const controller = new AbortController();
    api.get('/ai/history', { signal: controller.signal, timeout: 15000 }).then(({ messages: saved }) => {
      if (controller.signal.aborted) return;
      if (Array.isArray(saved)) setMessages(saved.filter(item => item &&
        (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string'));
      setHistoryReady(true);
    }).catch(failure => {
      if (controller.signal.aborted) return;
      if (failure?.status !== 404) setError(failure?.error || 'Không tải được lịch sử đã lưu.');
      setHistoryReady(true);
    });
    return () => controller.abort();
  }, [open, historyReady]);

  async function clearHistory() {
    if (busy || !historyReady || !window.confirm('Xóa toàn bộ lịch sử chat quản trị của tài khoản này?')) return;
    setBusy('clear');
    setError('');
    try {
      await api.delete('/ai/history', { timeout: 15000 });
      setMessages([]);
      setProductDraft(null);
      setActionDraft(null);
      setProductError('');
    } catch (failure) {
      setError(failure.error || 'Không xóa được lịch sử.');
    } finally {
      setBusy('');
    }
  }

  function changeOpen(value) {
    onOpenChange(value);
    if (!value) launcher.current?.focus();
  }

  async function ask(input, fromComposer = false, retry = null) {
    if (busy || !historyReady) return;
    const file = fromComposer ? attachment : retry?.file;
    const message = input.trim() || (file ? 'Trích xuất và tóm tắt nội dung tệp này.' : '');
    if (!message) return;
    if (hasPasswordMention(message)) {
      setError('Hãy bỏ phần mật khẩu khỏi tin nhắn. Bạn có thể nhập mật khẩu trong biểu mẫu tạo tài khoản.');
      return;
    }
    const outgoing = { role: 'user', content: message, filename: file?.name, privateTurn: Boolean(file) || emailMention.test(message) };
    setProductDraft(null);
    setActionDraft(null);
    setProductError('');
    setMessages((previous) => retry
      ? previous.map(item => item === retry ? outgoing : item)
      : [...previous, outgoing]);
    if (fromComposer) {
      setQuestion('');
      setAttachment(null);
      composer.current?.focus();
    }
    setError('');
    setBusy('ask');
    try {
      const response = await api.post('/ai/ask', {
        scope: 'admin',
        message,
        history: recentContext(messages),
        stream: true,
        ...(file?.image ? { image: file.image } : {}),
        ...(file?.document ? { document: file.document } : {}),
      }, {
        adapter: 'fetch',
        responseType: 'stream',
        headers: { Accept: 'application/x-ndjson, application/json' },
        timeout: REQUEST_TIMEOUT,
      });
      const result = await readChatResponse(response, ({ delta, status }) => {
        if (typeof status === 'string') setProgress(status);
        if (typeof delta === 'string') setPartial(previous => previous + delta);
      });
      const draftId = result.actionDraft || result.productDraft ? ++draftSequence.current : undefined;
      const privateTurn = outgoing.privateTurn || result.actionDraft?.fields?.some(field => field.type === 'password');
      if (result.actionDraft) {
        setActionDraft({ ...result.actionDraft, draftId });
      } else if (result.productDraft) {
        setProductDraft({ ...result.productDraft, draftId });
      }
      setMessages((previous) => [
        ...previous.map(item => item === outgoing && privateTurn ? { ...item, privateTurn } : item),
        { role: 'assistant', content: result.text, chart: result.chart, unit: result.unit, offline: result.offline,
          warning: result.warning, draftId, privateTurn },
      ]);
    } catch (failure) {
      const failed = await readChatError(failure);
      setMessages(previous => previous.map(item => item === outgoing ? { ...outgoing, failed, file } : item));
    } finally {
      setBusy('');
      setPartial('');
      setProgress('');
    }
  }

  async function createProduct(payload, draftId) {
    if (busy || savingProduct.current || productDraft?.draftId !== draftId) return;
    savingProduct.current = true;
    setProductError('');
    setBusy('product');
    try {
      const product = await api.post('/ai/products', payload);
      setProductDraft(null);
      setMessages(previous => [...previous, {
        role: 'assistant',
        content: `Đã thêm ${product.name} · ${formatVND(product.price)}.`,
        productCreated: true,
      }]);
      window.dispatchEvent(new Event('cafe:products-changed'));
    } catch (failure) {
      setProductError(failure.error || 'Chưa xác nhận được món đã lưu. Hãy kiểm tra danh sách sản phẩm trước khi thử lại.');
    } finally {
      savingProduct.current = false;
      setBusy('');
    }
  }

  async function confirmAction(payload, draftId) {
    if (busy || savingProduct.current || actionDraft?.draftId !== draftId) return;
    savingProduct.current = true;
    setProductError('');
    setBusy('action');
    try {
      const { text } = await api.post('/ai/actions', { ...payload, token: actionDraft.token }, { timeout: 15000 });
      setActionDraft(null);
      setMessages(previous => [...previous, { role: 'assistant', content: text, privateTurn: payload.kind !== 'stockPlan' }]);
      window.dispatchEvent(new Event('cafe:admin-changed'));
    } catch (failure) {
      setProductError(failure.error || 'Chưa xác nhận được kết quả. Hãy kiểm tra trang quản lý trước khi thử lại.');
    } finally {
      savingProduct.current = false;
      setBusy('');
    }
  }

  async function showAlerts() {
    if (busy) return;
    setError('');
    setBusy('alerts');
    try {
      const { alerts } = await api.get('/ai/alerts', { timeout: 15000 });
      setMessages((previous) => [...previous, {
        role: 'notice',
        content: alerts?.length ? alerts.map((alert) => `• ${alert}`).join('\n') : 'Không có cảnh báo đang hoạt động.',
      }]);
    } catch (failure) {
      setError(failure.error || 'Không tải được cảnh báo.');
    } finally {
      setBusy('');
    }
  }

  async function selectFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy) return;
    setBusy('file');
    setAttachment(null);
    setError('');
    try {
      setAttachment(await readAttachment(file));
    } catch (failure) {
      setError(failure.message || 'Không đọc được tệp.');
    } finally {
      setBusy('');
    }
  }

  return (
    <div className={`u215 cafe-copilot ${open ? 'is-open' : ''}`} onKeyDown={(event) => {
      if (open && event.key === 'Escape') {
        event.stopPropagation();
        changeOpen(false);
      }
    }}>
      <section id="cafe-copilot-panel" className="u215-wg" role="dialog" aria-labelledby="cafe-copilot-title" aria-hidden={!open} inert={!open}>
        <header className="u215-wh flex items-start justify-between gap-2">
          <div>
            <h2 id="cafe-copilot-title" className="text-base font-extrabold">Trợ lý quản trị</h2>
            <p className="mt-1 text-xs text-violet-100">Tra cứu dữ liệu và thực hiện thao tác quản trị</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Link className="rounded-md px-1 py-2 text-xs font-bold underline underline-offset-4" to="/backend/ai-settings">Cài đặt AI</Link>
            <button type="button" className="grid size-11 place-items-center rounded-lg hover:bg-white/10"
              aria-label="Xóa lịch sử chat Admin" title="Xóa lịch sử chat" disabled={!historyReady || Boolean(busy)}
              onClick={clearHistory}><Trash2 size={17} aria-hidden="true" /></button>
          </div>
        </header>
        <div className="u215-ms" ref={transcript} role="log" aria-live="polite" aria-label="Lịch sử hội thoại">
          {!historyReady && <p role="status" className="u215-b bt">Đang tải lịch sử hội thoại…</p>}
          {historyReady && !messages.length && <p className="u215-b bt">Bạn có thể hỏi về doanh thu hoặc yêu cầu thêm món, tạo mã giảm giá, thêm nhân viên hoặc bàn.</p>}
          {messages.map(({ role, content, chart, unit, filename, offline, warning, failed, draftId, productCreated }, index) => (
            <div className={`u215-b ${role === 'user' ? 'me' : 'bt'}`} key={index}>
              {role === 'notice' && <p className="mb-1 font-extrabold">Cảnh báo</p>}
              {offline && <p className="mb-1 text-xs font-bold text-violet-800">Dữ liệu từ hệ thống</p>}
              {role === 'assistant' ? <AiMessage content={content} /> : <p className="whitespace-pre-wrap break-words">{content}</p>}
              {warning && <p className="mt-2 break-words text-xs font-bold">{warning}</p>}
              {filename && <p className="mt-1 break-all text-xs">Tệp: {filename}</p>}
              {failed && <div role="alert" className="mt-2 border-t border-white/40 pt-2 text-xs">
                <p>{failed}</p>
                {index === messages.length - 1 && <button type="button" disabled={Boolean(busy)}
                  className="min-h-11 font-bold underline underline-offset-4"
                  onClick={() => ask(content, false, messages[index])}>Thử lại</button>}
              </div>}
              {Array.isArray(chart) && chart.length > 0 && <ReportChart chart={chart} unit={unit} />}
              {draftId && productDraft?.draftId === draftId && (
                <ProductDraft key={draftId} draft={productDraft} disabled={Boolean(busy)}
                  saving={busy === 'product'} error={productError}
                  onConfirm={payload => createProduct(payload, draftId)}
                  onCancel={() => { setProductDraft(null); setProductError(''); }} />
              )}
              {draftId && actionDraft?.draftId === draftId && (
                <ActionDraft key={draftId} draft={actionDraft} disabled={Boolean(busy)}
                  saving={busy === 'action'} error={productError}
                  onConfirm={payload => confirmAction(payload, draftId)}
                  onCancel={() => { setActionDraft(null); setProductError(''); }} />
              )}
              {productCreated && (
                <Link className="mt-2 inline-flex min-h-11 items-center text-sm font-bold text-violet-800 underline"
                  onClick={() => changeOpen(false)} to="/backend/products">Xem sản phẩm</Link>
              )}
            </div>
          ))}
          {partial && <div className="u215-b bt whitespace-pre-wrap break-words" aria-live="off">{partial}</div>}
          {busy && <div className="u215-ty" role="status">
            <span>{busy === 'clear' ? 'Đang xóa lịch sử…' : busy === 'file' ? 'Đang đọc tệp…' : busy === 'alerts' ? 'Đang tải cảnh báo…' :
              busy === 'product' || busy === 'action' ? 'Đang xác nhận thao tác…' : progress || 'Đang chuẩn bị câu trả lời…'}</span>
          </div>}
          {error && <p role="alert" className="break-words rounded-xl bg-red-50 p-2 text-xs font-semibold text-red-800">{error}</p>}
        </div>
        <div className="u215-qs">
          {QUICK_QUESTIONS.map((prompt) => <button type="button" key={prompt} className="u215-qk" disabled={!historyReady || Boolean(busy)} onClick={() => ask(prompt)}>{prompt}</button>)}
          <button type="button" className="u215-qk inline-flex items-center gap-1.5" disabled={!historyReady || Boolean(busy)} onClick={showAlerts}><Bell size={13} aria-hidden="true" /> Cảnh báo</button>
        </div>
        <form onSubmit={(event) => { event.preventDefault(); ask(question, true); }}>
          {attachment && (
            <div className="mx-3 flex items-center gap-1 rounded-xl bg-violet-50 px-2 text-xs text-violet-950">
              <span className="min-w-0 flex-1 truncate" title={attachment.name}>{attachment.name} · sẽ gửi để phân tích</span>
              <button type="button" className="grid size-11 shrink-0 place-items-center" aria-label="Bỏ tệp đính kèm" disabled={Boolean(busy)} onClick={() => setAttachment(null)}><X size={16} /></button>
            </div>
          )}
          <div className="u215-ip">
            <label className="cafe-copilot-file" title="Đính kèm JPG, PNG, XLSX, CSV hoặc TXT">
              <input type="file" className="sr-only" accept=".png,.jpg,.jpeg,.xlsx,.csv,.txt" onChange={selectFile} disabled={Boolean(busy)} aria-label="Đính kèm ảnh hoặc tài liệu" />
              <Paperclip size={18} aria-hidden="true" />
            </label>
            <textarea ref={composer} className="cafe-copilot-question" rows={1} maxLength={MAX_QUESTION_LENGTH}
              value={question} onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form.requestSubmit();
                }
              }}
              placeholder="Nhập câu hỏi…" aria-label="Nhập câu hỏi cho trợ lý" />
            <button type="submit" className="cafe-copilot-send" disabled={!historyReady || Boolean(busy) || (!question.trim() && !attachment)} aria-label="Gửi câu hỏi"><Send size={18} /></button>
          </div>
          {question.length >= MAX_QUESTION_LENGTH * .9 && <p className="px-3 pb-2 text-right text-xs tabular-nums">
            {numberFormatter.format(question.length)} / {numberFormatter.format(MAX_QUESTION_LENGTH)} ký tự
          </p>}
        </form>
      </section>
      <button type="button" ref={launcher} className="u215-ln" aria-label={open ? 'Đóng trợ lý quản trị' : 'Mở trợ lý quản trị'} aria-controls="cafe-copilot-panel" aria-expanded={open} onClick={() => changeOpen(!open)}>
        <Sparkles className="c" aria-hidden="true" />
        {!open && <span>Trợ lý AI</span>}
        <X className="x" aria-hidden="true" />
      </button>
    </div>
  );
}
