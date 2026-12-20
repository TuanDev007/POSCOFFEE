import AiMessage from '../ai/AiMessage';
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Coffee, Loader2, Maximize2, Minimize2, Mic, MicOff, RotateCcw, Sparkles, X } from 'lucide-react';
import './VoiceOrder.css';
import api from '../../api/client';
import { menuChoices, parseVoiceOrder, planVoiceOrder } from './cartAssistant';
import { formatVND } from '../../utils/currency';
import { chatContext, readChat, writeChat } from './orderChat';

const outline = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-2 text-xs font-bold text-slate-800 hover:bg-violet-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 disabled:pointer-events-none disabled:opacity-50';
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-2 border-slate-800 bg-violet-700 px-4 text-sm font-bold text-white hover:bg-violet-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 disabled:pointer-events-none disabled:opacity-50';

export default function VoiceOrder({ inventoryKitchen = false, serviceQueue = false, docked, cart, products, table, onApply, onClose, chatKey, shift }) {
  const dialog = useRef(null);
  const feed = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [sent, setSent] = useState('');
  const [showAll, setShowAll] = useState(false);
  const modal = !docked || expanded;
  const recognition = useRef(null);
  const request = useRef(null);
  const [message, setMessage] = useState('');
  const [transcript, setTranscript] = useState(() => readChat(chatKey));
  const [saveFailed, setSaveFailed] = useState(false);
  const [pending, setPending] = useState(null);
  const input = useRef(null);
  const [response, setResponse] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  useEffect(() => {
    const element = dialog.current;
    if (modal) element.showModal();
    else element.setAttribute('open', '');
    return () => element.close();
  }, [modal]);

  useEffect(() => {
    const log = feed.current;
    log.scrollTop = transcript.length || error ? log.scrollHeight : 0;
  }, [transcript, response, error, busy]);

  useEffect(() => {
    return () => {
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

  function save(entries) {
    const recent = entries.slice(-200);
    setTranscript(recent);
    setSaveFailed(!writeChat(chatKey, recent));
  }

  function updateMessage(value) {
    setShowAll(false);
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
    const history = chatContext(transcript, shift);
    const question = { role: 'user', content: prompt, shift };
    save([...transcript, question]);
    setSent(prompt);
    setMessage('');
    setBusy(true);
    setResponse(null);
    setError('');
    try {
      const simple = history.length ? [] : parseVoiceOrder(prompt, products);
      const result = await api.post('/ai/ask', {
        scope: 'pos', serviceQueue, inventoryKitchen,
        message: prompt,
        history,
        pending: pending?.cart === cart && pending.products === products ? pending.items : undefined,
        draft: simple.length ? simple : undefined,
        table,
        cart: cart.map(item => ({ id: item.productId, name: item.name, quantity: item.quantity, note: item.note })),
      }, { signal: controller.signal, timeout: 30000 });
      if (controller.signal.aborted) return;
      const offline = result.offline === true;
      const items = serviceQueue ? [] : offline ? simple : result.items;
      const plan = planVoiceOrder(cart, products, items);
      const text = offline
        ? result.warning || 'Chế độ cục bộ chỉ nhận câu lệnh đơn giản với tên món đầy đủ.'
        : typeof result.text === 'string' ? result.text.slice(0, serviceQueue ? 2400 : 1200) : '';
      const complete = Boolean(!offline && (plan || !items?.length) && (text || result.choices?.length));
      const content = text || result.choices?.join(' · ') || (plan ? 'Đã soạn đề xuất.' : 'Chưa xác định được món.');
      save([...transcript, { ...question, complete }, { role: 'assistant', content, shift, complete }]);
      setSent('');
      if (complete) {
        if (plan) setPending({items,cart,products});
        setResponse({choices: result.choices || [],plan,cart,products});
        return;
      }
      setResponse({ plan, cart, products });
      if (!plan && (offline || !text || items?.length)) {
        setError('Chưa tìm được thay đổi hợp lệ. Hãy kiểm tra tên món và số lượng trong giỏ.');
      }
    } catch (problem) {
      if (!controller.signal.aborted) {
        setError(problem?.status === 403 || problem?.code === 'AI_DISABLED'
          ? 'Trợ lý chưa được bật hoặc tài khoản không có quyền sử dụng.'
          : problem?.error || 'Chưa thể kết nối trợ lý. Bạn có thể thử lại.');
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
  const compact = !message.trim() && !replies.length && !resetChoices;

  function choose(value) {
    updateMessage(value);
    input.current?.focus();
  }

  function resetDraft(value = '') {
    setSent('');
    setPending(null);
    choose(value);
  }

  function clearChat() {
    if (transcript.length && !window.confirm('Xóa lịch sử trò chuyện của ' + table + ' trên trình duyệt này?')) return;
    save([]);
    resetDraft();
  }

  function apply() {
    if (!response?.plan || stale) return;
    onApply(response.plan.cart);
    const changes = response.plan.changes.map(({ name, delta, note }) =>
      (delta > 0 ? '+' : '') + delta + ' ' + name + (note ? ' (' + note + ')' : ''));
    save([...transcript, { role: 'receipt', content: ('Đã cập nhật giỏ · ' + changes.join(', ')).slice(0, 2400), shift }]);
    resetDraft();
    setExpanded(false);
    if (!docked) onClose();
  }

  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <dialog ref={dialog} aria-labelledby="voice-order-title"
      onCancel={event => { event.preventDefault(); if (docked) setExpanded(false); else onClose(); }}
      className={modal ? 'order-ai order-ai-modal' : 'order-ai order-ai-docked'}>
      <header className="flex shrink-0 items-center gap-2 bg-violet-700 px-3 py-3 text-white">
        <span className="grid size-10 place-items-center rounded-xl bg-white/15"><Sparkles size={21}/></span>
        <div className="min-w-0 flex-1">
          <h2 id="voice-order-title" className="font-extrabold">{inventoryKitchen ? 'Trợ lý pha chế' : serviceQueue ? 'Trợ lý phục vụ' : 'Trợ lý gọi món'}</h2>
          <p className="truncate text-xs text-violet-100">{inventoryKitchen ? 'Định lượng và tồn kho' : serviceQueue ? 'Phiếu đã pha chế xong · Chưa giao' : <>{table} · {count} món trong giỏ</>}</p>
        </div>
        <button aria-label="Xóa lịch sử chat" title="Xóa lịch sử chat" disabled={busy || listening} onClick={clearChat}><RotateCcw size={17}/></button>
        {docked && <button aria-label={expanded ? 'Thu nhỏ' : 'Mở rộng'} onClick={() => setExpanded(!expanded)}>
          {expanded ? <Minimize2 size={17}/> : <Maximize2 size={17}/>}
        </button>}
        <button aria-label="Đóng trợ lý" onClick={onClose}><X size={20}/></button>
      </header>
      {saveFailed && <p role="alert" className="bg-amber-50 p-2 text-xs text-amber-900">Không thể lưu thay đổi lịch sử trên trình duyệt này.</p>}
      <div ref={feed} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-sm" aria-live="polite">
        {serviceQueue && !transcript.length && <div className="rounded-2xl bg-white p-4 shadow-sm">
          <h3 className="mb-2 font-bold text-brand-link">{inventoryKitchen ? 'Bạn đang pha món gì?' : 'Bạn cần mang món đến bàn nào?'}</h3>
          <p>{inventoryKitchen ? 'Hỏi về công thức hoặc số phần còn pha được.' : 'Mình có thể kiểm tra phiếu chờ giao, tìm món có ghi chú và gợi ý thứ tự giao. Bạn xác nhận nhận món và giao món trên từng phiếu.'}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(inventoryKitchen ? ['Món nào hết nguyên liệu?', 'Xem định lượng từng món'] : ['Bàn nào nên giao trước?', 'Có bao nhiêu đơn chờ giao?', 'Món nào có ghi chú?']).map(text =>
              <button key={text} type="button" className={outline} onClick={() => choose(text)}>{text}</button>)}
          </div>
        </div>}
        {!serviceQueue && !transcript.length && <>
          <div className="rounded-2xl rounded-tl-sm border border-violet-100 bg-white p-4 shadow-sm">
            <h3 className="mb-2 flex items-center gap-2 font-bold text-violet-800"><Coffee size={18}/> Khách muốn dùng gì?</h3>
            <p>Nhập hoặc đọc tên món, số lượng và ghi chú. Mình sẽ soạn đơn để bạn kiểm tra trước khi thêm vào giỏ.</p>
            {choices.length > 0 && !message && <button className="mt-3 w-full rounded-xl bg-violet-50 p-3 text-left text-violet-800 hover:bg-violet-100"
              onClick={() => choose('2 ' + choices[0].product.name + ' ít đá')}>“2 {choices[0].product.name} ít đá”</button>}
          </div>
          <div className="flex flex-wrap gap-2">
            {['Gợi ý món ít ngọt', 'Có món nào dưới 40k?', 'Tư vấn món bán kèm'].map(text => <button key={text} onClick={() => choose(text)} className="rounded-full border border-violet-200 bg-white px-3 py-2 text-xs font-bold text-violet-800 hover:bg-violet-100">{text}</button>)}
          </div>
        </>}
        {transcript.map(({role, content}, i) => <div key={i} className={role === 'receipt'
          ? 'break-words rounded-xl bg-emerald-50 p-3 text-xs font-bold text-emerald-800'
          : 'order-ai-bubble ' + role}>{role === 'assistant' ? <AiMessage content={content} /> : content}</div>)}
        {busy && <p role="status" className="flex items-center gap-2 text-violet-800"><Loader2 size={16} className="motion-safe:animate-spin"/> Đang xem yêu cầu…</p>}
        {error && <div role="alert" className="rounded-xl bg-amber-50 p-3 text-amber-950">{error}
          {sent && <button className="ml-2 underline" onClick={() => choose(sent)}>Sửa và gửi lại</button>}
        </div>}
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
        {!response?.plan && !busy && !listening && (!compact || !transcript.length) && (replies.length > 0 || choices.length > 0) && (
          <section aria-label="Lựa chọn món" className="space-y-2">
            <h3 className="text-sm font-bold">{resetChoices ? 'Chọn món để bắt đầu lại' : replies.length || message.trim() ? 'Chọn phương án phù hợp' : 'Chọn nhanh từ menu'}</h3>
            <div className="grid grid-cols-2 gap-2 p-1">
              {replies.length ? replies.map((reply,index) => {
                const product = products.find(p => p.name === reply);
                return <button type="button" key={index} className={outline + ' flex-col gap-0 py-2'} onClick={() => choose(reply)}>
                  {reply}{product && <span className="text-xs text-violet-700">{formatVND(product.price)}</span>}
                </button>;
              }) : (compact && !showAll ? choices.slice(0, 6) : choices).map(({product,message:next}) => (
                <button type="button" key={product.id} disabled={next.length > 500}
                  className={outline + ' flex-col gap-0 py-2'} onClick={() => {
                    if (resetChoices) resetDraft(next);
                    else choose(next);
                  }}>
                  {product.name}<span className="text-xs text-violet-700">{formatVND(product.price)}</span>
                </button>
              ))}
            </div>
            {compact && choices.length > 6 && <button className="w-full py-2 text-xs font-bold text-violet-700" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Thu gọn' : `Xem tất cả ${choices.length} món`}
            </button>}
          </section>
        )}

      </div>
      <form onSubmit={preview} className={'u452 shrink-0 p-3 ' + (busy ? 'is-gen' : '')}>
        <div className="u452-box">
          <span className="u452-glow"/>
          <textarea
            ref={input}
            id="voice-order-request"
            rows={1}
            maxLength={500}
            readOnly={busy || listening}
            value={message}
            onChange={event => updateMessage(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form.requestSubmit();
              }
            }}
            placeholder={inventoryKitchen ? 'Hỏi về định lượng…' : serviceQueue ? 'Hỏi về bàn, đơn hoặc món chờ giao…' : pending ? 'Điều chỉnh đơn vừa soạn…' : 'Nhập món hoặc hỏi trợ lý…'}
            className="u452-ta" aria-label={serviceQueue ? 'Hỏi trợ lý phục vụ' : 'Yêu cầu gọi món'}/>
          <div className="u452-bar">
            {SpeechRecognition && <button type="button" className="u452-add" onClick={toggleMicrophone} disabled={busy}
              aria-label={listening ? 'Dừng nghe' : 'Dùng micro'} aria-pressed={listening}
              title="Trình duyệt có thể gửi âm thanh đến dịch vụ nhận diện giọng nói">
              {listening ? <MicOff/> : <Mic/>}
            </button>}
            <span className="text-xs text-slate-500">{listening ? 'Đang nghe…' : SpeechRecognition ? 'Nhập bằng giọng nói' : 'Enter để gửi'}</span>
            <button className="u452-send" type={busy ? 'button' : 'submit'}
              disabled={!busy && (!message.trim() || listening)} aria-label={busy ? 'Dừng trả lời' : 'Gửi yêu cầu'}
              onClick={busy ? () => { request.current?.abort(); setBusy(false); setMessage(sent); setSent(''); } : undefined}>
              <ArrowUp/><span className="u452-sq"/>
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
