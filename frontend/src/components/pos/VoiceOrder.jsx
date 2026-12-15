import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, MicOff, Sparkles, X } from 'lucide-react';
import api from '../../api/client';
import { menuChoices, parseVoiceOrder, planVoiceOrder } from './cartAssistant';
import { formatVND } from '../../utils/currency';

const outline = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-2 border-slate-800 bg-white px-3 text-sm font-bold text-slate-800 hover:bg-violet-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 disabled:pointer-events-none disabled:opacity-50';
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-2 border-slate-800 bg-violet-700 px-4 text-sm font-bold text-white hover:bg-violet-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 disabled:pointer-events-none disabled:opacity-50';

export default function VoiceOrder({ cart, products, table, onApply, onClose }) {
  const dialog = useRef(null);
  const recognition = useRef(null);
  const request = useRef(null);
  const [message, setMessage] = useState('');
  const [history, setHistory] = useState([]);
  const [pending, setPending] = useState(null);
  const input = useRef(null);
  const [response, setResponse] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => {
      element.close();
      request.current?.abort();
      const speech = recognition.current;
      if (speech) {
        speech.onresult = null;
        speech.onerror = null;
        speech.onend = null;
        speech.abort();
      }
      recognition.current = null;
    };
  }, []);

  function updateMessage(value) {
    setMessage(value.slice(0, 500));
    setResponse(null);
    setError('');
  }

  function toggleMicrophone() {
    if (recognition.current) {
      recognition.current.stop();
      return;
    }
    const speech = new SpeechRecognition();
    speech.lang = 'vi-VN';
    speech.onresult = event => updateMessage(Array.from(event.results, result => result[0].transcript).join(' '));
    speech.onerror = () => setError('Không nhận được giọng nói. Kiểm tra quyền micro hoặc nhập yêu cầu bên dưới.');
    speech.onend = () => {
      recognition.current = null;
      setListening(false);
    };
    try {
      speech.start();
      recognition.current = speech;
      setListening(true);
    } catch {
      setError('Không thể mở micro. Bạn vẫn có thể nhập yêu cầu.');
    }
  }

  async function preview(event) {
    event.preventDefault();
    const prompt = message.trim();
    if (!prompt || request.current || listening) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setResponse(null);
    setError('');
    try {
      const simple = history.length ? [] : parseVoiceOrder(prompt, products);
      const result = await api.post('/ai/ask', {
        scope: 'pos',
        message: prompt,
        history,
        pending: pending?.cart === cart && pending.products === products ? pending.items : undefined,
        draft: simple.length ? simple : undefined,
        table,
        cart: cart.map(item => ({ id: item.productId, name: item.name, quantity: item.quantity, note: item.note })),
      }, { signal: controller.signal, timeout: 30000 });
      const offline = result.offline === true;
      const items = offline ? simple : result.items;
      const plan = planVoiceOrder(cart, products, items);
      const text = offline
        ? result.warning || 'Chế độ cục bộ chỉ nhận câu lệnh đơn giản với tên món đầy đủ.'
        : typeof result.text === 'string' ? result.text.slice(0, 1200) : '';
      if (!offline && (plan || !items?.length) && (text || result.choices?.length)) {
        setHistory(previous => [...previous, {role:'user',content:prompt}, {role:'assistant',content:text}].slice(-8));
        setMessage('');
        if (plan) setPending({items,cart,products});
        setResponse({choices: result.choices || [],plan,cart,products});
        return;
      }
      setResponse({ plan, text, cart, products });
      if (!plan && (offline || !text || items?.length)) {
        setError('Chưa tìm được thay đổi hợp lệ. Hãy kiểm tra tên món và số lượng trong giỏ.');
      }
    } catch (problem) {
      if (!controller.signal.aborted) {
        setError(problem?.status === 403 || problem?.code === 'AI_DISABLED'
          ? 'Trợ lý gọi món chưa được bật hoặc tài khoản không có quyền sử dụng.'
          : problem?.error || 'Chưa thể kết nối trợ lý gọi món. Bạn có thể thử lại hoặc chọn món trực tiếp.');
      }
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const stale = response?.plan && (response.cart !== cart || response.products !== products);
  const matches = menuChoices(message, products);
  const resetChoices = error && !matches.length;
  const choices = resetChoices ? menuChoices('', products) : matches;
  const replies = response?.choices || [];

  function choose(value) {
    updateMessage(value);
    input.current?.focus();
  }

  function restart(value = '') {
    setHistory([]);
    setPending(null);
    choose(value);
  }

  function apply() {
    if (!response?.plan || stale) return;
    onApply(response.plan.cart);
    onClose();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="voice-order-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      className="m-auto max-h-[90dvh] w-[calc(100%_-_1.5rem)] max-w-lg overflow-y-auto rounded-2xl border-2 border-slate-800 bg-[#FFFDF5] p-0 text-slate-800 shadow-xl backdrop:bg-slate-900/60"
    >
      <header className="flex items-start gap-3 border-b-2 border-slate-200 bg-white p-4 sm:px-5">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-violet-200 bg-violet-100 text-violet-700"><Sparkles size={20} /></span>
        <div className="min-w-0 flex-1">
          <h2 id="voice-order-title" className="font-black">Trợ lý gọi món</h2>
          <p className="mt-0.5 break-words text-sm text-slate-600">{table ? `${table} · ` : ''}Giỏ hàng hiện tại</p>
        </div>
        <button type="button" className={outline} aria-label="Đóng trợ lý" onClick={onClose}><X size={18} /></button>
      </header>
      <form className="space-y-4 p-4 sm:px-5" onSubmit={preview}>
        {history.length > 0 && (
          <div className="space-y-2 rounded-xl bg-violet-50 p-3 text-sm" aria-live="polite">
            <p className="break-words text-slate-600">{history.at(-2).content}</p>
            <p className="whitespace-pre-line break-words leading-relaxed">{history.at(-1).content}</p>
            <button type="button" disabled={busy || listening} className="font-semibold text-violet-800 underline"
              onClick={() => restart()}>Bắt đầu lại</button>
          </div>
        )}
        <div>
          <label htmlFor="voice-order-request" className="mb-1.5 block text-sm font-bold">{history.length ? 'Trả lời trợ lý' : 'Nhập yêu cầu gọi món'}</label>
          <textarea
            ref={input}
            id="voice-order-request"
            rows={3}
            maxLength={500}
            disabled={busy || listening}
            value={message}
            onChange={event => updateMessage(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form.requestSubmit();
              }
            }}
            placeholder={pending ? 'Ví dụ: Đổi một ly sang ít đường nhé' : history.length ? 'Chọn bên dưới hoặc nhập câu trả lời' : 'Ví dụ: Mình thích vị thanh, bạn gợi ý món nào dưới 50k?'}
            className="block w-full resize-y rounded-xl border-2 border-slate-300 bg-white p-3 text-sm focus:border-violet-600 focus:outline-none"
          />
        </div>
        {!response?.plan && !busy && !listening && (replies.length > 0 || choices.length > 0) && (
          <section aria-label="Lựa chọn món" className="space-y-2">
            <h3 className="text-sm font-bold">{resetChoices ? 'Chọn món để bắt đầu lại' : replies.length || message.trim() ? 'Chọn phương án phù hợp' : 'Chọn nhanh từ menu'}</h3>
            <div className="grid max-h-44 grid-cols-2 gap-2 overflow-y-auto p-1">
              {replies.length ? replies.map((reply,index) => {
                const product = products.find(p => p.name === reply);
                return <button type="button" key={index} className={outline + ' flex-col gap-0 py-2'} onClick={() => choose(reply)}>
                  {reply}{product && <span className="text-xs text-violet-700">{formatVND(product.price)}</span>}
                </button>;
              }) : choices.map(({product,message:next}) => (
                <button type="button" key={product.id} disabled={next.length > 500}
                  className={outline + ' flex-col gap-0 py-2'} onClick={() => {
                    if (resetChoices) restart(next);
                    else choose(next);
                  }}>
                  {product.name}<span className="text-xs text-violet-700">{formatVND(product.price)}</span>
                </button>
              ))}
            </div>
          </section>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {SpeechRecognition && (
            <button type="button" className={outline} onClick={toggleMicrophone} disabled={busy} aria-pressed={listening}>
              {listening ? <MicOff size={16} /> : <Mic size={16} />}
              {listening ? 'Dừng nghe' : 'Dùng micro'}
            </button>
          )}
          <button type="submit" className={primary + ' ml-auto'} disabled={!message.trim() || busy || listening}>
            {busy && <Loader2 size={16} className="motion-safe:animate-spin" />}
            {busy ? 'Đang phân tích…' : history.length ? 'Gửi tiếp' : 'Xem đề xuất'}
          </button>
        </div>
        <p className="text-xs leading-relaxed text-slate-600" aria-live="polite">
          {listening ? 'Đang nghe…' : SpeechRecognition ? 'Trình duyệt có thể gửi âm thanh đến dịch vụ nhận diện giọng nói.' : 'Trình duyệt này không hỗ trợ nhập giọng nói.'}
        </p>
        {error && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
        {response?.text && <p role="status" className="break-words text-sm text-slate-700">{response.text}</p>}
        {response?.plan && (
          <section aria-label="Thay đổi đề xuất" className="overflow-hidden rounded-xl border-2 border-slate-200 bg-white">
            <ul className="divide-y divide-slate-100">
              {response.plan.changes.map(({ name, delta, before, after, note }, index) => (
                <li key={index} className="flex items-start gap-2 px-3 py-2.5 text-sm">
                  <span className={delta > 0 ? 'font-black text-emerald-800' : 'font-black text-rose-800'}>{delta > 0 ? '+' : '−'}{Math.abs(delta)}</span>
                  <div className="min-w-0 flex-1 break-words">
                    <p className="font-semibold">{name}</p>
                    {note && <p className="mt-1 text-xs text-amber-900">{note}</p>}
                  </div>
                  <span className="shrink-0 text-slate-500" aria-label={`Số lượng từ ${before} thành ${after}`}>{before} → {after}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-violet-50 p-3">
              {stale && <p role="alert" className="w-full text-sm text-amber-900">Giỏ hàng đã thay đổi. Hãy xem lại đề xuất.</p>}
              <button type="button" className={primary} onClick={apply} disabled={Boolean(stale)}>Áp dụng vào giỏ</button>
            </div>
          </section>
        )}
      </form>
    </dialog>
  );
}
