import { filterCustomers, searchText } from '../../utils/search';
import SuggestedProducts from '../../components/pos/SuggestedProducts';
import VoiceOrder from '../../components/pos/VoiceOrder';
import { orderChatKey } from '../../components/pos/orderChat';
import { changeCartQuantity, serializeCartLines } from '../../components/pos/cartAssistant';
import CartQuantity from '../../components/pos/CartQuantity';
import { formatVND } from '../../utils/currency';
import { paymentLabel, paymentReferenceLabel, printFontStylesheet } from '../../components/pos/labels';
import { useEffect, useState, useCallback, useRef } from 'react';
import { connectRealtime } from '../../api/realtime';
import { useAuthStore } from '../../store/authStore';
import api from '../../api/client';
import ProductPhoto from '../../components/ui/ProductPhoto';
import toast from 'react-hot-toast';
import {
  Armchair, ShoppingBag, User, Ticket, ChefHat, Search,
  Loader2, CheckCircle2, Wallet, CreditCard,
  Printer, Coins, Sparkles, Coffee, ShoppingCart,
  X, Mail, Plus, Check
} from 'lucide-react';


/* ─────────────────────────────────────────────────────────
   SMALL HELPERS
───────────────────────────────────────────────────────── */
function Modal({ title, onClose, children, maxW = 'max-w-md' }) {
  return (
    <div className="fixed inset-0 bg-[#1c120c]/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div 
        className={`bg-white border-2 border-slate-800 rounded-2xl w-full ${maxW} max-h-[90vh] flex flex-col`}
        style={{ boxShadow: 'var(--pop-shadow-lg)', animation: 'modalIn 0.18s ease-out' }}
      >
        <div className="flex items-center justify-between p-5 border-b-2 border-slate-100 bg-white rounded-t-2xl shrink-0">
          <h3 className="text-slate-800 font-bold text-lg font-outfit">{title}</h3>
          <button onClick={onClose} aria-label="Đóng" className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 bg-[var(--brand-bg)] rounded-b-2xl font-jakarta text-slate-700 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   RECEIPT MODAL
───────────────────────────────────────────────────────── */
function ReceiptModal({ order, onClose, onNewOrder }) {
  const completedOrder = order;
  const [emailInput, setEmailInput] = useState(order?.customers?.[0]?.email || order?.customer?.email || '');
  const [sendingEmail, setSendingEmail] = useState(false);

  const handlePrint = () => {
    const o = completedOrder;
    const lines = (o.lines || [])
      .map(l => {
        const rate = parseFloat(l.product?.tax || 0);
        const lineTax = parseFloat(l.lineTotal || 0) * (rate / 100);
        const taxText = rate > 0 ? `<br/><span style="font-size:10px;color:#555">Thuế ${rate}%: ${formatVND(lineTax)}</span>` : '';
        return `<tr><td>${l.product?.name} &times; ${l.quantity}${taxText}</td><td class="amt">${formatVND(Number(l.lineTotal))}</td></tr>`;
      })
      .join('');
    const discount = parseFloat(o.discountAmount || 0);
    const paymentRows = (o.payments || [])
      .map(p => `<tr><td style="font-size:11px;color:#555">Thanh toán bằng ${paymentLabel(p.paymentMethod)} ${p.paymentReference ? `(${paymentReferenceLabel(p.paymentReference)})` : ''}</td><td class="amt" style="font-size:11px;color:#555">${formatVND(Number(p.amount))}</td></tr>`)
      .join('');
    const customerNames = o.customers?.map(c => c.name).join(', ') || o.customer?.name || '';

    // Calculate tax breakdown
    const taxBreakdown = {};
    (o.lines || []).forEach(l => {
      const rate = parseFloat(l.product?.tax || 0);
      const lineTotal = parseFloat(l.lineTotal || 0);
      if (!taxBreakdown[rate]) taxBreakdown[rate] = 0;
      taxBreakdown[rate] += lineTotal * (rate / 100);
    });
    const totalPreTax = Object.values(taxBreakdown).reduce((s, v) => s + v, 0);
    const actualTax = parseFloat(o.taxAmount || 0);
    const scale = totalPreTax > 0 ? (actualTax / totalPreTax) : 0;

    const taxHtmlLines = Object.keys(taxBreakdown).sort((a, b) => parseFloat(a) - parseFloat(b)).map(rateStr => {
      const rate = parseFloat(rateStr);
      const amt = taxBreakdown[rateStr] * scale;
      return `<div class="row"><span>Thuế (${rate}%)</span><span>${formatVND(amt)}</span></div>`;
    }).join('');

    const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><link rel="stylesheet" href="${printFontStylesheet}"><title>Hóa đơn ${o.orderNumber}</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:'Be Vietnam Pro',system-ui,sans-serif;font-size:13px;color:#000;background:#fff;width:300px;padding:16px}
  h1{text-align:center;font-size:18px;font-weight:bold;margin-bottom:4px}
  .center{text-align:center;font-size:11px;color:#555;margin-bottom:12px}
  .row{display:flex;justify-content:space-between;margin:3px 0;font-size:12px}
  .divider{border-top:1px dashed #999;margin:8px 0}
  table{width:100%;border-collapse:collapse;margin:6px 0}
  td{padding:3px 0;font-size:12px}
  td.amt{text-align:right;white-space:nowrap}
  .total-row{display:flex;justify-content:space-between;font-weight:bold;font-size:15px;margin-top:6px;border-top:2px solid #000;padding-top:6px}
  .footer{text-align:center;font-size:11px;color:#555;margin-top:12px}
  @media print{@page{size:80mm auto;margin:0}body{width:80mm;padding:8px}}
</style></head><body>
  <h1>☕ Cafe POS</h1>
  <div class="center">Cảm ơn quý khách!</div>
  <div class="row"><span>Mã đơn</span><span>${o.orderNumber}</span></div>
  <div class="row"><span>Bàn</span><span>${o.table?.tableNumber || 'Mang đi'}</span></div>
  ${customerNames ? `<div class="row"><span>Khách hàng</span><span>${customerNames}</span></div>` : ''}
  <div class="row"><span>Ngày giờ</span><span>${new Date(o.createdAt).toLocaleString('vi-VN')}</span></div>
  <div class="divider"></div>
  <table>${lines}</table>
  <div class="divider"></div>
  <div class="row"><span>Tạm tính</span><span>${formatVND(Number(o.subtotal||0))}</span></div>
  ${discount > 0 ? `<div class="row"><span>Giảm giá</span><span>-${formatVND(discount)}</span></div>` : ''}
  ${taxHtmlLines}
  <div class="total-row"><span>TỔNG CỘNG</span><span>${formatVND(Number(o.total||0))}</span></div>
  ${paymentRows ? `<table>${paymentRows}</table>` : ''}
  <div class="footer">Cảm ơn quý khách. Hẹn gặp lại!</div>
</body></html>`;

    const old = document.getElementById('__receipt_frame__');
    if (old) old.remove();
    const iframe = document.createElement('iframe');
    iframe.id = '__receipt_frame__';
    iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;border:none';
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument || iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    iframe.contentWindow.addEventListener('load', async () => {
      await doc.fonts.ready;
      if (!iframe.isConnected) return;
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      setTimeout(() => iframe.remove(), 3000);
    }, { once: true });
    doc.close();
  };

  const handleSendEmail = async () => {
    if (!emailInput) return toast.error('Vui lòng nhập địa chỉ email');
    setSendingEmail(true);
    try {
      await api.post(`/orders/${completedOrder.id}/send-receipt`,
        { email: emailInput });
      toast.success(`Đã gửi hóa đơn đến ${emailInput}`);
    } catch (err) {
      toast.error(err.error || 'Không gửi được email');
    } finally { setSendingEmail(false); }
  };

  return (
    <Modal title="Đã thanh toán" onClose={onClose} maxW="max-w-lg">

      <div className="text-center mb-6">
        <div className="flex justify-center mb-2">
          <CheckCircle2 className="text-emerald-500 animate-bounce" size={48} />
        </div>
        <div className="text-emerald-600 font-bold text-xl font-outfit">Thanh toán thành công</div>
      </div>

      {/* Receipt body */}
      <div 
        className="bg-white border-2 border-slate-800 rounded-xl p-5 space-y-2 text-sm tabular-nums text-slate-800"
        style={{ boxShadow: 'var(--pop-shadow-sm)' }}
      >
        <div className="flex items-center justify-center gap-2 text-slate-800 font-bold text-lg mb-3 font-outfit">
          <Coffee size={18} className="text-violet-600" />
          <span>Cafe POS</span>
        </div>
        <div className="flex justify-between text-slate-500">
          <span>Mã đơn</span><span className="text-slate-800 font-bold">{order.orderNumber}</span>
        </div>
        <div className="flex justify-between text-slate-500">
          <span>Bàn</span><span className="text-slate-800 font-bold">{order.table?.tableNumber?.toUpperCase() || 'Mang đi'}</span>
        </div>
        {((order.customers && order.customers.length > 0) || order.customer) && (
          <div className="flex justify-between text-slate-500">
            <span>Khách hàng</span>
            <span className="text-slate-800 font-bold truncate max-w-[180px]">
              {order.customers?.map(c => c.name).join(', ') || order.customer?.name}
            </span>
          </div>
        )}
        <div className="flex justify-between text-slate-500">
          <span>Ngày giờ</span><span className="text-slate-800 font-bold">{new Date(order.createdAt).toLocaleString('vi-VN')}</span>
        </div>
        <div className="border-t border-dashed border-slate-300 my-3" />
        {order.lines?.map(l => {
          const rate = parseFloat(l.product?.tax || 0);
          const lineTax = parseFloat(l.lineTotal || 0) * (rate / 100);
          return (
            <div key={l.id} className="flex justify-between items-start">
              <div className="flex flex-col">
                <span className="text-slate-600 font-semibold">{l.product?.name} × {l.quantity}</span>
                {rate > 0 && (
                  <span className="text-[10px] text-emerald-600 font-medium leading-none mt-0.5">
                    Thuế {rate}% ({formatVND(lineTax)})
                  </span>
                )}
              </div>
              <span className="text-slate-800 font-bold">{formatVND(l.lineTotal)}</span>
            </div>
          );
        })}
        <div className="border-t border-dashed border-slate-300 my-3" />
        <div className="flex justify-between text-slate-500"><span>Tạm tính</span><span className="font-medium text-slate-800">{formatVND(order.subtotal)}</span></div>
        {parseFloat(order.discountAmount) > 0 && (
          <div className="flex justify-between text-emerald-600 font-medium"><span>Giảm giá</span><span>−{formatVND(order.discountAmount)}</span></div>
        )}
        {(() => {
          const linesBreakdown = {};
          order.lines?.forEach(l => {
            const rate = parseFloat(l.product?.tax || 0);
            const lineTotal = parseFloat(l.lineTotal || 0);
            if (!linesBreakdown[rate]) linesBreakdown[rate] = 0;
            linesBreakdown[rate] += lineTotal * (rate / 100);
          });
          const totalPreTax = Object.values(linesBreakdown).reduce((s, v) => s + v, 0);
          const actualTax = parseFloat(order.taxAmount || 0);
          const scale = totalPreTax > 0 ? (actualTax / totalPreTax) : 0;

          return Object.keys(linesBreakdown).sort((a, b) => parseFloat(a) - parseFloat(b)).map(rateStr => {
            const rate = parseFloat(rateStr);
            const amt = linesBreakdown[rateStr] * scale;
            return (
              <div key={rate} className="flex justify-between text-slate-500">
                <span>Thuế ({rate}%)</span>
                <span className="font-medium text-slate-800">{formatVND(amt)}</span>
              </div>
            );
          });
        })()}
        <div className="flex justify-between text-violet-600 font-bold text-base mt-2">
          <span>TỔNG CỘNG</span><span>{formatVND(order.total)}</span>
        </div>
        {order.payments && order.payments.length > 0 && (
          <div className="mt-3 space-y-1 pt-2 border-t border-slate-100 text-xs text-slate-550 font-jakarta">
            <div className="font-bold text-slate-700">Chi tiết thanh toán</div>
            {order.payments.map((p, idx) => (
              <div key={idx} className="flex justify-between">
                <span>{paymentLabel(p.paymentMethod)} {p.paymentReference ? `(${paymentReferenceLabel(p.paymentReference)})` : ''}</span>
                <span className="font-bold text-slate-800">{formatVND(p.amount)}</span>
              </div>
            ))}
          </div>
        )}
        <div className="text-center text-slate-400 text-xs mt-4">Cảm ơn quý khách. Hẹn gặp lại!</div>
      </div>

      <div className="flex gap-4 mt-5 no-print font-outfit">
        <button 
          onClick={handlePrint} 
          className="flex-1 bg-white hover:bg-slate-50 text-slate-800 border-2 border-slate-800 py-2.5 rounded-xl text-sm font-bold transition flex items-center justify-center gap-1.5"
          style={{ boxShadow: 'var(--pop-shadow-sm)' }}
        >
          <Printer size={16} /> In hóa đơn
        </button>
        <button 
          onClick={onNewOrder} 
          className="flex-1 bg-violet-600 hover:bg-violet-700 border-2 border-slate-800 text-white py-2.5 rounded-xl text-sm font-bold transition flex items-center justify-center gap-1.5"
          style={{ boxShadow: 'var(--pop-shadow-sm)' }}
        >
          <Plus size={16} /> Tạo đơn mới
        </button>
      </div>

      <div className="flex gap-3 mt-4 no-print font-jakarta">
        <input
          type="email"
          value={emailInput}
          onChange={e => setEmailInput(e.target.value)}
          placeholder="customer@email.com"
          className="flex-1 bg-white border-2 border-slate-300 text-slate-800
                     rounded-xl px-3 py-2 text-sm focus:outline-none
                     focus:border-slate-800 focus:ring-0 transition"
        />
        <button
          onClick={handleSendEmail}
          disabled={sendingEmail}
          className="bg-violet-600 hover:bg-violet-700 text-white border-2 border-slate-800 px-5 py-2
                     rounded-xl text-sm font-bold disabled:opacity-50 transition flex items-center justify-center"
          style={{ boxShadow: 'var(--pop-shadow-sm)' }}
        >
          {sendingEmail ? <span>Đang gửi…</span> : <span className="flex items-center gap-1.5"><Mail size={16} /> Gửi hóa đơn</span>}
        </button>
      </div>
    </Modal>
  );
}

/* ─────────────────────────────────────────────────────────
   COUPON MODAL
───────────────────────────────────────────────────────── */
function CouponModal({ coupon, context, contextKey, onApply, onClose }) {
  const [code, setCode] = useState(coupon?.code || '');
  const [studentVerified, setStudentVerified] = useState(Boolean(coupon?.studentVerified));
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const handleApply = async (e) => {
    e.preventDefault();
    setErr(''); setLoading(true);
    try {
      const validated = await api.post('/coupons/validate', { ...context, code, studentVerified });
      onApply({ ...validated, studentVerified: studentVerified && Boolean(validated.conditions?.studentOnly), contextKey });
      toast.success(`Đã áp dụng mã "${validated.code}"`);
      onClose();
    } catch (e) { setErr(e.error || 'Mã giảm giá không hợp lệ'); }
    finally { setLoading(false); }
  };

  return (
    <Modal title="Áp dụng mã giảm giá" onClose={onClose}>
      <form onSubmit={handleApply} className="space-y-4 font-jakarta">
        <input required aria-label="Mã giảm giá" value={code} onChange={e => setCode(e.target.value.toUpperCase())}
          placeholder="Nhập mã giảm giá"
          className="w-full bg-white border-2 border-slate-300 text-slate-800 rounded-xl px-3 py-2.5 tabular-nums uppercase focus:outline-none focus:border-slate-800 transition" />
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={studentVerified} onChange={event => setStudentVerified(event.target.checked)} />
          Đã kiểm tra thẻ sinh viên của khách (nếu mã yêu cầu)
        </label>
        {err && <div role="alert" className="text-rose-600 text-sm bg-rose-50 border-2 border-rose-200 rounded-xl px-3 py-2">{err}</div>}
        <div className="flex gap-4 font-outfit">
          <button type="button" onClick={onClose} className="flex-1 bg-white hover:bg-slate-50 text-slate-800 border-2 border-slate-800 py-2.5 rounded-xl font-bold transition shadow-pop-sm">Hủy</button>
          <button type="submit" disabled={loading} className="flex-1 bg-violet-600 hover:bg-violet-700 border-2 border-slate-800 text-white py-2.5 rounded-xl font-bold disabled:opacity-50 transition shadow-pop-sm">
            {loading ? 'Đang kiểm tra…' : 'Áp dụng mã giảm giá'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ─────────────────────────────────────────────────────────
   CUSTOMER MODAL
───────────────────────────────────────────────────────── */
function CustomerModal({ onAssign, onClose }) {
  const [search, setSearch] = useState('');
  const [customerList, setCustomers] = useState([]);
  const customers = filterCustomers(customerList, search);
  const [newForm, setNewForm] = useState({ name: '', email: '', phone: '' });
  const [tab, setTab] = useState('search');

  useEffect(() => {
    let active = true;
    api.get('/customers').then(data => {
      if (active) setCustomers(data || []);
    }).catch(() => {
      if (active) toast.error('Không tải được danh sách khách hàng');
    });
    return () => { active = false; };
  }, []);

  const createAndAssign = async (e) => {
    e.preventDefault();
    try {
      const c = await api.post('/customers', newForm);
      onAssign(c);
    } catch { toast.error('Không tạo được khách hàng'); }
  };

  return (
    <Modal title="Chọn khách hàng" onClose={onClose}>
      <div className="flex gap-1 bg-slate-100 border-2 border-slate-800 rounded-xl p-1 mb-4 font-outfit">
        {['search', 'new'].map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`flex-1 py-1.5 rounded-lg text-sm font-bold capitalize transition ${tab === t ? 'bg-violet-600 text-white border border-slate-800' : 'text-slate-600 hover:text-slate-800'}`}
            style={{ boxShadow: tab === t ? 'var(--pop-shadow-sm)' : 'none' }}>
            {t === 'search' ? 'Tìm khách hàng' : 'Thêm khách hàng'}
          </button>
        ))}
      </div>

      {tab === 'search' && (
        <div className="space-y-3 font-jakarta">
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Tìm theo tên, email hoặc số điện thoại…"
            className="w-full bg-white border-2 border-slate-300 text-slate-800 rounded-xl px-3 py-2.5 focus:outline-none focus:border-slate-800 transition" />
          <div className="space-y-1 max-h-48 overflow-y-auto">
            {customers.map(c => (
              <button key={c.id} onClick={() => onAssign(c)}
                className="w-full text-left px-3 py-2.5 bg-white border-2 border-slate-200 hover:border-slate-800 rounded-xl transition mb-2"
                style={{ boxShadow: 'var(--pop-shadow-sm)' }}>
                <div className="text-slate-800 text-sm font-bold font-outfit">{c.name}</div>
                <div className="text-slate-500 text-xs mt-0.5">{c.email || c.phone || '—'}</div>
              </button>
            ))}
            {search && customers.length === 0 && <div className="text-slate-500 text-sm text-center py-4">Không tìm thấy khách hàng</div>}
          </div>
        </div>
      )}

      {tab === 'new' && (
        <form onSubmit={createAndAssign} className="space-y-3 font-jakarta">
          <input required value={newForm.name} onChange={e => setNewForm({ ...newForm, name: e.target.value })}
            placeholder="Họ và tên *"
            className="w-full bg-white border-2 border-slate-300 text-slate-800 rounded-xl px-3 py-2 focus:outline-none focus:border-slate-800 transition" />
          <input type="email" value={newForm.email} onChange={e => setNewForm({ ...newForm, email: e.target.value })}
            placeholder="Email"
            className="w-full bg-white border-2 border-slate-300 text-slate-800 rounded-xl px-3 py-2 focus:outline-none focus:border-slate-800 transition" />
          <input value={newForm.phone} onChange={e => setNewForm({ ...newForm, phone: e.target.value })}
            placeholder="Số điện thoại"
            className="w-full bg-white border-2 border-slate-300 text-slate-800 rounded-xl px-3 py-2 focus:outline-none focus:border-slate-800 transition" />
          <div className="flex gap-4 pt-2 font-outfit">
            <button type="button" onClick={onClose} className="flex-1 bg-white hover:bg-slate-50 text-slate-800 border-2 border-slate-800 py-2 rounded-xl font-bold transition shadow-pop-sm">Hủy</button>
            <button type="submit" className="flex-1 bg-violet-600 hover:bg-violet-700 border-2 border-slate-800 text-white py-2 rounded-xl font-bold transition shadow-pop-sm">Tạo và chọn</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

/* ─────────────────────────────────────────────────────────
   MAIN: ORDER VIEW
───────────────────────────────────────────────────────── */
export default function OrderView({ table, session, existingOrder, initialOrder, onOrderComplete, onOrderUpdate, assistantEnabled = true }) {
  const { user } = useAuthStore();
  /* ── data ── */
  const [availability, setAvailability] = useState([]);
  const [choosing, setChoosing] = useState(null);
  useEffect(() => {
    let active = true;
    const refresh = () => api.get('/inventory/availability').then(rows => {
      if (active) setAvailability(rows);
    }).catch(() => { if (active) setAvailability([]); });
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => { active = false; clearInterval(timer); };
  }, []);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [promotions, setPromotions] = useState([]);
  const [dataLoading, setDataLoading] = useState(true);

  /* ── cart ── */
  const [cartItems, setCartItems] = useState([]);
  const [activeCat, setActiveCat] = useState('all');
  const [localSearch, setLocalSearch] = useState('');
  const [coupon, setCoupon] = useState(null);
  const [couponFailure, setCouponFailure] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [currentOrder, setCurrentOrder] = useState(existingOrder);
  const [mobileTab, setMobileTab] = useState('products');

  const assignCustomer = (c) => {
    setCustomers(prev => {
      if (prev.some(x => x.id === c.id)) return prev;
      return [...prev, c];
    });
  };

  const removeCustomer = (id) => {
    setCustomers(prev => prev.filter(c => c.id !== id));
  };

  /* ── UI state ── */
  const [showPayment, setShowPayment] = useState(false);
  const [showCoupon, setShowCoupon] = useState(false);
  const [showCustomer, setShowCustomer] = useState(false);
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1280px)').matches);
  const [assistantOpen, setAssistantOpen] = useState(null);
  const showVoiceOrder = assistantEnabled && (assistantOpen ?? wide);
  const chatKey = orderChatKey(user, table?.id);
  useEffect(() => {
    const screen = window.matchMedia('(min-width: 1280px)');
    const resize = () => setWide(screen.matches);
    screen.addEventListener('change', resize);
    return () => screen.removeEventListener('change', resize);
  }, []);
  const [showReceipt, setShowReceipt] = useState(false);
  const [hideCustomerSuggest, setHideCustomerSuggest] = useState(false);
  const [paidOrder, setPaidOrder] = useState(null);
  const [payMethod, setPayMethod] = useState(null);
  const [cashReceived, setCashReceived] = useState('');
  const [cardRef, setCardRef] = useState('');
  const [payLoading, setPayLoading] = useState(false);
  const [kitchenLoading, setKitchenLoading] = useState(false);
  const saveTimerRef = useRef(null);
  const [loadedOrderId, setLoadedOrderId] = useState(null);
  const [loadedDraft, setLoadedDraft] = useState(null);
  const currentOrderRef = useRef(existingOrder);
  const onOrderUpdateRef = useRef(onOrderUpdate);
  const lastSavedSignatureRef = useRef(null);

  useEffect(() => {
    currentOrderRef.current = currentOrder;
  }, [currentOrder]);

  useEffect(() => {
    onOrderUpdateRef.current = onOrderUpdate;
  }, [onOrderUpdate]);

  /* ── Split Payment state ── */
  const [isSplit, setIsSplit] = useState(false);
  const [splitMode, setSplitMode] = useState('equal'); // 'equal' | 'item'
  const [equalCount, setEqualCount] = useState(2);
  const [paidSplits, setPaidSplits] = useState([]);
  const [activeSplitIdx, setActiveSplitIdx] = useState(null);
  const [itemAssignments, setItemAssignments] = useState({});

  const closePayment = () => {
    setShowPayment(false);
    setIsSplit(false);
    setSplitMode('equal');
    setEqualCount(2);
    setPaidSplits([]);
    setActiveSplitIdx(null);
    setItemAssignments({});
  };

  const getEqualSplits = () => {
    const share = Math.floor(total / equalCount);
    const remainder = total % equalCount;
    return Array.from({ length: equalCount }, (_, index) => ({
      index,
      name: `Khách ${index + 1}`,
      amount: share + (index < remainder ? 1 : 0)
    }));
  };

  const numGuests = Math.max(2, customers.length);
  const getGuestName = (idx) => {
    if (customers[idx]) return customers[idx].name;
    return `Khách ${idx + 1}`;
  };

  const getAssignedGuest = (itemIdx) => {
    const guest = itemAssignments[itemIdx] ?? 0;
    return guest < numGuests ? guest : 0;
  };

  const getItemSplits = () => {
    const parts = Array.from({ length: numGuests }, (_, g) => ({
      index: g,
      name: getGuestName(g),
      subtotal: 0,
      preDiscountTax: 0,
      amount: 0
    }));

    cartItems.forEach((item, itemIdx) => {
      const guestIdx = getAssignedGuest(itemIdx);
      const itemSubtotal = item.price * item.quantity;
      parts[guestIdx].subtotal += itemSubtotal;
      parts[guestIdx].preDiscountTax += itemSubtotal * (parseFloat(item.tax || 0) / 100);
    });

    let runningSubtotal = 0;
    let runningTax = 0;
    let allocatedTotal = 0;
    parts.forEach(part => {
      // Round cumulative amounts so the guest shares add up to the checkout total.
      runningSubtotal += part.subtotal;
      runningTax += part.preDiscountTax;
      const cumulativeNet = subtotal > 0 ? Math.round(afterDiscount * runningSubtotal / subtotal) : 0;
      const cumulativeTax = preDiscountTaxAmount > 0 ? Math.round(tax * runningTax / preDiscountTaxAmount) : 0;
      const cumulativeTotal = cumulativeNet + cumulativeTax;
      part.amount = cumulativeTotal - allocatedTotal;
      allocatedTotal = cumulativeTotal;
    });

    return parts;
  };

  const confirmSplitPayment = (method, reference) => {
    setPaidSplits(prev => {
      const next = [...prev];
      next[activeSplitIdx] = { amount: activeSplitAmount, method, reference };
      return next;
    });
    setActiveSplitIdx(null);
  };

  const resetSplitPayment = (idx) => {
    setPaidSplits(prev => {
      const next = [...prev];
      next[idx] = null;
      return next;
    });
  };



  /* ── load master data ── */
  useEffect(() => {
    Promise.all([
      api.get('/products'),
      api.get('/categories'),
      api.get('/payment-methods'),
      api.get('/promotions'),
    ]).then(([p, c, pm, pr]) => {
      setProducts(p || []);
      setCategories(c || []);
      setPaymentMethods((pm || []).filter(m => m.isEnabled && ['CASH', 'CARD'].includes(m.name)));
      setPromotions(pr || []);
    }).catch(() => toast.error('Không tải được danh sách sản phẩm'))
      .finally(() => setDataLoading(false));
  }, []);

  // Only replace the editable cart when switching orders. Local saves also
  // record the assigned ID so their response cannot overwrite newer edits.
  const incomingOrder = initialOrder || existingOrder;
  const incomingOrderId = incomingOrder?.id ?? null;
  if (incomingOrderId !== loadedOrderId) {
    const items = incomingOrder?.cartItems ?? incomingOrder?.lines?.map(line => ({
      productId: line.productId,
      name: line.product?.name,
      price: parseFloat(line.unitPrice),
      quantity: line.quantity,
      note: line.note ?? '',
      color: line.product?.category?.color,
      tax: parseFloat(line.product?.tax || 0),
    })) ?? [];
    const assigned = Array.isArray(incomingOrder?.customers)
      ? incomingOrder.customers
      : incomingOrder?.customer ? [incomingOrder.customer] : [];

    setLoadedOrderId(incomingOrderId);
    setCurrentOrder(incomingOrder ?? null);
    setCartItems(items);
    setCustomers(assigned);
    setCoupon(incomingOrder?.couponCode ? {
      code: incomingOrder.couponCode,
      studentVerified: Boolean(incomingOrder.studentVerified),
      verifiedCustomers: JSON.stringify(assigned.map(customer => customer.id)),
    } : null);
    setCouponFailure(null);
    setLoadedDraft(incomingOrder ? {
      lines: serializeCartLines(items),
      tableId: incomingOrder.tableId ?? table?.id ?? null,
      customerIds: assigned.map(customer => customer.id),
      couponCode: incomingOrder.couponCode || null,
      studentVerified: Boolean(incomingOrder.studentVerified),
    } : null);
    if (!incomingOrder) {
      setPayMethod(null);
      setCashReceived('');
      setHideCustomerSuggest(false);
    }
  }

  useEffect(() => {
    lastSavedSignatureRef.current = loadedDraft ? JSON.stringify(loadedDraft) : null;
  }, [loadedDraft]);

  const couponContextKey = JSON.stringify({
    lines: serializeCartLines(cartItems),
    customerIds: customers.map(customer => customer.id),
  });
  const verifiedCustomers = JSON.stringify(customers.map(customer => customer.id));
  const studentVerified = Boolean(coupon?.studentVerified && coupon.verifiedCustomers === verifiedCustomers);
  const couponCode = coupon?.code || null;
  const couponOrderId = currentOrder?.id || null;
  const couponReady = !couponCode || coupon.contextKey === couponContextKey;
  const couponError = couponFailure?.contextKey === couponContextKey && couponFailure?.code === couponCode ? couponFailure.error : '';
  useEffect(() => {
    if (!couponCode || couponReady) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const validated = await api.post('/coupons/validate', {
          ...JSON.parse(couponContextKey), code: couponCode, studentVerified, orderId: couponOrderId,
        }, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setCoupon({ ...validated, studentVerified, verifiedCustomers, contextKey: couponContextKey });
        setCouponFailure(null);
      } catch (error) {
        if (!controller.signal.aborted) setCouponFailure({ code: couponCode, contextKey: couponContextKey,
          error: error.error || 'Không kiểm tra được mã. Hãy thử lại hoặc bỏ mã.' });
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [couponCode, couponReady, couponOrderId, couponContextKey, studentVerified, verifiedCustomers]);

  /* ── Socket.IO connection for real-time status updates ── */
  useEffect(() => {
    const orderId = currentOrder?.id;
    if (!orderId) return;
    const { socket, close } = connectRealtime();
    let closed = false;
    // Read the persisted status again after a reconnect to recover missed events.
    socket.on('connect', () => {
      api.get('/orders/' + orderId).then(order => {
        const current = currentOrderRef.current;
        if (closed || current?.id !== orderId || current.status === order.status) return;
        const nextOrder = { ...current, status: order.status };
        currentOrderRef.current = nextOrder;
        setCurrentOrder(nextOrder);
        onOrderUpdateRef.current?.(nextOrder);
      }).catch(() => {});
    });

    socket.on('ticket-updated', (updated) => {
      if (updated.orderId === orderId && currentOrderRef.current) {
        const nextStatus = updated.order?.status || (updated.stage === 'COMPLETED' ? 'READY' : 'SENT_TO_KITCHEN');
        if (currentOrderRef.current.status !== nextStatus) {
          const nextOrder = { ...currentOrderRef.current, status: nextStatus };
          currentOrderRef.current = nextOrder;
          setCurrentOrder(nextOrder);
          onOrderUpdateRef.current?.(nextOrder);
        }
      }
    });

    socket.on('order-cancelled', ({ orderId: cancelledId }) => {
      if (cancelledId === orderId && currentOrderRef.current) {
        const nextOrder = { ...currentOrderRef.current, status: 'CANCELLED' };
        currentOrderRef.current = nextOrder;
        setCurrentOrder(nextOrder);
        onOrderUpdateRef.current?.(nextOrder);
      }
    });

    return () => { closed = true; close(); };
  }, [currentOrder?.id, user?.id, user?.organizationId]);

  /* ── sync external search ── */

  /* ─── Promotions check ─── */
  const subtotal = cartItems.reduce((s, i) => s + (i.price || i.unitPrice || 0) * i.quantity, 0);
  const getActivePromotions = () => {
    const triggered = [];

    promotions.forEach(promo => {
      if (!promo.isActive) return;

      if (promo.applyTo === 'ORDER' && subtotal >= parseFloat(promo.minOrderAmount)) {
        const disc = promo.discountType === 'PERCENTAGE'
          ? (subtotal * parseFloat(promo.discountValue)) / 100
          : parseFloat(promo.discountValue);
        triggered.push({ name: promo.name, discount: Math.round(disc), type: 'auto' });
      }

      if (promo.applyTo === 'PRODUCT') {
        const quantity = cartItems.reduce((total, item) =>
          total + (item.productId === promo.productId ? Number(item.quantity) : 0), 0);
        if (quantity > 0 && quantity >= promo.minQuantity) {
          const disc = promo.discountType === 'PERCENTAGE'
            ? (subtotal * parseFloat(promo.discountValue)) / 100
            : parseFloat(promo.discountValue);
          triggered.push({ name: promo.name, discount: Math.round(disc), type: 'auto' });
        }
      }
    });

    return triggered;
  };



  /* ────── computed values ────── */
  const activePromos = getActivePromotions();
  const promoDiscount = activePromos.reduce((s, p) => s + p.discount, 0);
  
  const couponData = coupon;
  const setCouponData = setCoupon;
  const couponDiscountAmt = couponReady ? Number(couponData?.couponDiscount || 0) : 0;
  
  const totalDiscount = couponReady && couponData?.discountAmount != null
    ? Number(couponData.discountAmount) : Math.min(subtotal, promoDiscount + couponDiscountAmt);
  const afterDiscount = subtotal - totalDiscount;

  const preDiscountTaxAmount = cartItems.reduce((s, i) => {
    const rate = parseFloat(i.tax || 0);
    const itemTotal = (i.price || i.unitPrice || 0) * i.quantity;
    return s + itemTotal * (rate / 100);
  }, 0);

  const tax = subtotal > 0 ? Math.round(preDiscountTaxAmount * (afterDiscount / subtotal)) : 0;
  const total = afterDiscount + tax;
  const splitParts = isSplit ? (splitMode === 'equal' ? getEqualSplits() : getItemSplits()) : [];
  const payableParts = splitParts.filter(part => part.amount > 0);
  const activeSplit = splitParts[activeSplitIdx];
  const activeSplitAmount = activeSplit?.amount ?? 0;
  const isSplitFullyPaid = total > 0 && payableParts.every(part => paidSplits[part.index]?.amount === part.amount);

  const getTaxBreakdown = (items, totalTax, preDiscountTax) => {
    const breakdown = {};
    items.forEach(i => {
      const rate = parseFloat(i.tax !== undefined ? i.tax : (i.product?.tax !== undefined ? i.product.tax : 0));
      const price = parseFloat(i.price !== undefined ? i.price : (i.unitPrice !== undefined ? i.unitPrice : 0));
      const qty = parseInt(i.quantity || 0, 10);
      const itemTotal = price * qty;
      if (!breakdown[rate]) {
        breakdown[rate] = 0;
      }
      breakdown[rate] += itemTotal * (rate / 100);
    });

    const scaleFactor = preDiscountTax > 0 ? totalTax / preDiscountTax : 0;
    let runningTax = 0;
    let allocated = 0;
    return Object.keys(breakdown).sort((a, b) => parseFloat(a) - parseFloat(b)).map(rateStr => {
      runningTax += breakdown[rateStr];
      const cumulative = Math.round(runningTax * scaleFactor);
      const amount = cumulative - allocated;
      allocated = cumulative;
      return { rate: parseFloat(rateStr), amount };
    });
  };

  const taxBreakdown = getTaxBreakdown(cartItems, tax, preDiscountTaxAmount);

  const cashChange = cashReceived ? Math.max(0, parseFloat(cashReceived) - total) : null;
  const invalidCash = payMethod === 'CASH' && cashReceived !== ''
    && (!Number.isInteger(Number(cashReceived)) || Number(cashReceived) < 0);

  /* ────── filtered products ────── */
  const dishQuery = searchText(localSearch);
  const visibleProducts = products.filter(p => {
    const matchCat = activeCat === 'all' || p.categoryId === activeCat;
    const matchSearch = !dishQuery || searchText(p.name).includes(dishQuery);
    return matchCat && matchSearch;
  });

  /* ────── cart helpers ────── */
  const addToCart = (product, choice) => {
    const options = availability.filter(row => row.productId === product.id);
    if (!choice && options.length > 1) return setChoosing(product);
    const selected = choice || options[0];
    const note = selected?.variant ? '[BOM:' + selected.variant + ']' : '';
    if (selected && !currentOrder?.id && selected.available <= cartItems
      .filter(item => item.productId === product.id && (item.note || '') === note)
      .reduce((total, item) => total + item.quantity, 0)) return toast.error('Không đủ nguyên liệu cho món này.');
    if (cartItems.some(item => item.productId === product.id && (item.note || '') === note && item.quantity >= 99)) {
      toast.error('Mỗi dòng món tối đa 99 phần.');
      return;
    }
    setCartItems(prev => changeCartQuantity(prev, product, 1, note));
    toast.success(`Đã thêm ${product.name}`, {
      duration: 1500,
      style: { background: '#065f46', color: '#d1fae5', border: '1px solid #047857' },
      icon: <CheckCircle2 size={18} className="text-green-400" />,
    });
  };

  const updateQty = (idx, quantity) => {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) return;
    setCartItems(prev => prev.map((item, i) => i === idx ? { ...item, quantity } : item));
  };

  const removeItem = (idx) => setCartItems(prev => prev.filter((_, i) => i !== idx));

  /* ────── save draft ────── */
  const tableId = table?.id || null;
  const draftSignature = JSON.stringify({
    lines: serializeCartLines(cartItems),
    tableId,
    customerIds: customers.map(c => c.id),
    couponCode,
    studentVerified,
  });

  const saveDraft = useCallback(async () => {
    if (!session || !couponReady || couponError) return;
    const activeOrder = currentOrderRef.current;
    // Never create an empty draft order before the cashier adds an item
    if (!activeOrder && cartItems.length === 0) return;
    // Guard against auto-saving orders that are already paid/cancelled (or not editable)
    if (activeOrder && activeOrder.status !== 'DRAFT' && activeOrder.status !== 'SENT_TO_KITCHEN' && activeOrder.status !== 'READY') return;
    if (activeOrder && draftSignature === lastSavedSignatureRef.current) return;

    try {
      const lines = serializeCartLines(cartItems);
      if (activeOrder) {
        const order = await api.put(`/orders/${activeOrder.id}`, {
          lines,
          tableId,
          customerIds: customers.map(c => c.id),
          couponCode,
          studentVerified,
        });
        lastSavedSignatureRef.current = draftSignature;
        setLoadedOrderId(order.id);
        currentOrderRef.current = order;
        setCurrentOrder(order);
        onOrderUpdateRef.current?.(order);
      } else {
        const order = await api.post('/orders', {
          lines, sessionId: session.id,
          tableId,
          customerIds: customers.map(c => c.id),
          couponCode,
          studentVerified,
        });
        lastSavedSignatureRef.current = draftSignature;
        setLoadedOrderId(order.id);
        currentOrderRef.current = order;
        setCurrentOrder(order);
        onOrderUpdateRef.current?.(order);
      }
    } catch {
      // Retain the draft in the cart for the next save attempt.
    }
  }, [cartItems, session, tableId, customers, couponCode, studentVerified, couponReady, couponError, draftSignature]);

  /* debounce draft save */
  useEffect(() => {
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(saveDraft, 1500);
    return () => clearTimeout(saveTimerRef.current);
  }, [saveDraft]);

  /* ────── send to kitchen ────── */
  const handleSendKitchen = async () => {
    if (!cartItems.length) return toast.error('Giỏ hàng trống');
    if (!couponReady || couponError) return toast.error(couponError || 'Đang kiểm tra mã giảm giá');
    clearTimeout(saveTimerRef.current);
    setKitchenLoading(true);
    try {
      let order = currentOrder;
      const lines = serializeCartLines(cartItems);
      if (availability.length) await api.post('/inventory/check', {lines, orderId: order?.id});
      if (order) {
        if (order.status === 'DRAFT' || order.status === 'SENT_TO_KITCHEN' || order.status === 'READY') {
          order = await api.put(`/orders/${order.id}`, {
            lines,
            tableId: table?.id || null,
            customerIds: customers.map(c => c.id),
            couponCode: coupon?.code || null,
            studentVerified,
          });
          setCurrentOrder(order);
          onOrderUpdate?.(order);
        }
      } else {
        order = await api.post('/orders', {
          lines: serializeCartLines(cartItems),
          sessionId: session.id, tableId: table?.id || null,
          customerIds: customers.map(c => c.id), couponCode: coupon?.code || null,
          studentVerified,
        });
        setCurrentOrder(order);
        onOrderUpdate?.(order);
      }
      const updatedOrder = await api.put(`/orders/${order.id}/send-kitchen`);
      lastSavedSignatureRef.current = draftSignature;
      setLoadedOrderId(updatedOrder.id);
      currentOrderRef.current = updatedOrder;
      setCurrentOrder(updatedOrder);
      onOrderUpdateRef.current?.(updatedOrder);
      toast.success('Đã gửi đơn đến quầy pha chế', {
        icon: <ChefHat size={18} className="text-blue-400" />
      });
    } catch (err) { toast.error(err?.error || 'Không gửi được đơn đến quầy pha chế'); }
    finally { setKitchenLoading(false); }
  };

  /* ────── payment ────── */
  const handlePay = async () => {
    if (!cartItems.length) return toast.error('Giỏ hàng trống');
    if (!couponReady || couponError) return toast.error(couponError || 'Đang kiểm tra mã giảm giá');
    if (!isSplit && !payMethod) return toast.error('Chọn phương thức thanh toán');
    if (!isSplit && invalidCash) return toast.error('Nhập số tiền nguyên đồng');
    clearTimeout(saveTimerRef.current);
    setPayLoading(true);
    try {
      let order = currentOrder;
      const lines = serializeCartLines(cartItems);
      if (availability.length) await api.post('/inventory/check', {lines, orderId: order?.id});
      if (order) {
        if (order.status === 'DRAFT' || order.status === 'SENT_TO_KITCHEN' || order.status === 'READY') {
          order = await api.put(`/orders/${order.id}`, {
            lines,
            tableId: table?.id || null,
            customerIds: customers.map(c => c.id),
            couponCode: coupon?.code || null,
            studentVerified,
          });
          setCurrentOrder(order);
          onOrderUpdate?.(order);
        }
      } else {
        order = await api.post('/orders', {
          lines: serializeCartLines(cartItems),
          sessionId: session.id, tableId: table?.id || null,
          customerIds: customers.map(c => c.id), couponCode: coupon?.code || null,
          studentVerified,
        });
        setCurrentOrder(order);
        onOrderUpdate?.(order);
      }
      const paid = await api.put(`/orders/${order.id}/pay`, {
        paymentMethod: isSplit ? 'SPLIT' : payMethod,
        paymentReference: isSplit ? 'Chia hóa đơn' : (payMethod === 'CARD' ? cardRef : null),
        payments: isSplit ? payableParts.map(part => paidSplits[part.index]) : null
      });
      lastSavedSignatureRef.current = draftSignature;
      setLoadedOrderId(paid.id);
      currentOrderRef.current = paid;
      setCurrentOrder(paid);
      onOrderUpdateRef.current?.(paid);
      setPaidOrder(paid);
      setShowReceipt(true);
      closePayment();
      toast.success(`Đã thu ${formatVND(paid.total)}`, {
        duration: 3000,
        style: { background: '#064e3b', color: '#a7f3d0', border: '1px solid #059669' },
        icon: <Coins size={18} className="text-yellow-400" />,
      });
    } catch (err) { toast.error(err?.error || 'Thanh toán thất bại'); }
    finally { setPayLoading(false); }
  };

  const handleNewOrder = () => {
    clearTimeout(saveTimerRef.current);
    lastSavedSignatureRef.current = null;
    setLoadedDraft(null);
    currentOrderRef.current = null;
    setCartItems([]); setCoupon(null); setCustomers([]);
    setCurrentOrder(null); setPayMethod(null); setCashReceived('');
    setShowReceipt(false); setPaidOrder(null);
    onOrderComplete?.();
  };


  /* ────── render ────── */
  const BG     = 'var(--brand-bg)';
  const WHITE  = 'var(--brand-card)';
  const FG     = 'var(--brand-fg)';
  const MUTED  = 'var(--brand-muted-fg)';
  const BORDER = 'var(--brand-border)';
  const ACCENT = 'var(--brand-accent)';
  const EMERALD= '#34D399';
  const FONT_H = "'Be Vietnam Pro', system-ui, sans-serif";
  const FONT_B = "'Be Vietnam Pro', system-ui, sans-serif";
  const cartQuantities = new Map();
  for (const item of cartItems) {
    cartQuantities.set(item.productId, (cartQuantities.get(item.productId) ?? 0) + Number(item.quantity));
  }

  return (
    <div className="pos-layout flex flex-col lg:grid h-full min-h-0 overflow-hidden" style={{ background: BG, fontFamily: FONT_B }}>

      {/* Mobile segmented toggle */}
      <div className="lg:hidden shrink-0 px-4 py-2 bg-white border-b-2 border-slate-800" style={{ background: WHITE }}>
        <div className="flex bg-slate-150 p-0.5 rounded-xl border-2 border-slate-800" style={{ boxShadow: 'var(--pop-shadow-sm)' }}>
          <button
            type="button"
            onClick={() => setMobileTab('products')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-black transition-all ${mobileTab === 'products' ? 'bg-white text-slate-800 border-2 border-slate-800 shadow-sm' : 'text-slate-500'}`}
            style={{ fontFamily: FONT_H }}
          >
            Danh sách món
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('cart')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 ${mobileTab === 'cart' ? 'bg-white text-slate-800 border-2 border-slate-800 shadow-sm' : 'text-slate-500'}`}
            style={{ fontFamily: FONT_H }}
          >
            <span>Giỏ hàng</span>
            {cartItems.length > 0 && (
              <span className="bg-[var(--brand-secondary)] text-slate-900 text-[9px] font-black px-1.5 py-0.5 rounded-full border-2 border-slate-800" style={{ boxShadow: '1px 1px 0px 0px var(--brand-shadow)' }}>
                {cartItems.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* ══ LEFT — Product Grid ══════════════════════════ */}
      <div className={`flex-col min-h-0 min-w-0 flex-1 border-r ${mobileTab === 'products' ? 'flex' : 'hidden'} lg:flex`}
           style={{ borderColor: BORDER, background: BG }}>

        {/* Category tabs + Local search bar */}
        <div className="shrink-0 px-4 pt-3 pb-2 space-y-2" style={{ background: WHITE, borderBottom: `2px solid ${BORDER}` }}>
          <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: MUTED }} />
            <input
              value={localSearch}
              onChange={e => setLocalSearch(e.target.value)}
              placeholder="Tìm món…"
              className="w-full text-sm rounded-xl pl-9 pr-9 py-2.5 focus:outline-none transition"
              style={{ background: '#F8FAFC', border: `2px solid ${BORDER}`, color: FG }}
              onFocus={e => { e.target.style.borderColor = ACCENT; e.target.style.boxShadow = `4px 4px 0px 0px ${ACCENT}`; }}
              onBlur={e => { e.target.style.borderColor = BORDER; e.target.style.boxShadow = 'none'; }}
            />
            {localSearch && (
              <button
                onClick={() => setLocalSearch('')}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-650 p-1 hover:bg-slate-200/50 rounded-lg transition"
              >
                <X size={14} />
              </button>
            )}
          </div>
          {assistantEnabled && (
            <button
              type="button"
              disabled={dataLoading || !products.length}
              onClick={() => setAssistantOpen(!showVoiceOrder)}
              aria-expanded={showVoiceOrder}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border-2 border-violet-200 bg-violet-50 px-2.5 text-xs font-bold text-violet-800 hover:bg-violet-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 disabled:opacity-50 sm:px-3"
            >
              <Sparkles size={15} aria-hidden="true" /> {showVoiceOrder ? 'Ẩn trợ lý' : 'Trợ lý gọi món'}
            </button>
          )}
          </div>

          {/* Category tabs */}
          <div className="flex flex-wrap gap-1.5 pb-1">
            <button
              onClick={() => setActiveCat('all')}
              className="shrink-0 min-h-9 px-2.5 rounded-lg text-xs font-bold transition-all duration-200"
              style={activeCat === 'all'
                ? { background: ACCENT, color: '#fff', border: `2px solid ${FG}`, boxShadow: '2px 2px 0px 0px var(--brand-shadow)' }
                : { background: WHITE, color: MUTED, border: `2px solid ${BORDER}` }}
            >
              Tất cả
            </button>
            {categories.map(c => (
              <button
                key={c.id}
                onClick={() => setActiveCat(c.id)}
                className="shrink-0 min-h-9 px-2.5 rounded-lg text-xs font-bold transition-all duration-200"
                style={activeCat === c.id
                  ? { background: ACCENT, color: '#fff', border: `2px solid ${FG}`, boxShadow: '2px 2px 0px 0px var(--brand-shadow)' }
                  : { background: WHITE, color: MUTED, border: `2px solid ${BORDER}` }}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {/* Products grid */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3" style={{ background: BG }}>
          {dataLoading ? (
            <div className="pos-product-grid grid gap-3">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="rounded-xl" style={{ minHeight: 110, background: BORDER, animationDelay: `${i * 50}ms`, opacity: 0.6 }} />
              ))}
            </div>
          ) : (
            <div className="pos-product-grid grid gap-3">
              {visibleProducts.map(p => {
                const cartQuantity = cartQuantities.get(p.id) ?? 0;
                const inCart = cartQuantity > 0;
                const options = availability.filter(row => row.productId === p.id);
                const portions = Math.max(...options.map(row => row.available));
                return (
                  <button
                    key={p.id}
                    disabled={portions === 0 && !currentOrder?.id} onClick={() => addToCart(p)}
                    className="product-card group relative text-left rounded-xl p-2.5 min-w-0 transition-colors duration-200 active:scale-95 flex flex-col justify-between"
                    data-in-cart={inCart}
                  >
                    <div className="w-full">
                      <ProductPhoto name={p.name} image={p.photo?.image} className="pos-product-photo w-full mb-2 rounded-lg object-cover" />
                      {/* Product accent */}
                      <div className="w-full h-1 rounded-full mb-2.5" style={{ background: ACCENT }} />
                      <div className="product-card-name line-clamp-2 break-words mb-1" style={{ color: FG, fontFamily: FONT_H }}>{p.name}</div>
                      {options.length > 0 && <p className="text-xs font-bold mb-2">{!portions ? 'Hết nguyên liệu' : options.length > 1 ? 'Chọn phiên bản' : 'Có thể pha ' + portions + ' phần'}</p>}
                      {p.description && (
                        <div className="text-xs leading-4 text-slate-600 mb-2 line-clamp-2" style={{ fontFamily: FONT_B }}>
                          {p.description}
                        </div>
                      )}
                    </div>
                    <div className="flex items-baseline justify-between gap-1 mt-auto w-full">
                      <div className="font-black tabular-nums" style={{ color: 'var(--brand-link)', fontSize: 17 }}>{formatVND(p.price)}</div>
                      <div className="text-[10px] font-semibold" style={{ color: MUTED }}>{p.unitOfMeasure}</div>
                    </div>

                    {/* Qty badge if in cart */}
                    {inCart && (
                      <div
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center text-xs font-black text-white border-2 border-white"
                        style={{ background: ACCENT }}
                      >
                        {cartQuantity}
                      </div>
                    )}
                    {/* Add (+) on hover */}
                    {!inCart && (
                      <div className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center text-white text-sm font-black opacity-0 group-hover:opacity-100 transition border-2 border-white"
                           style={{ background: ACCENT }}>
                        +
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          {!dataLoading && visibleProducts.length === 0 && (
            <div className="flex flex-col items-center justify-center h-48 gap-3 text-center">
              <div className="w-16 h-16 rounded-2xl flex items-center justify-center border-2" style={{ background: WHITE, borderColor: BORDER, boxShadow: `4px 4px 0px 0px ${BORDER}` }}>
                <Search size={28} style={{ color: MUTED }} />
              </div>
              <div className="text-sm font-semibold" style={{ color: MUTED }}>
                {localSearch ? `Không tìm thấy món khớp với "${localSearch}"` : 'Danh mục này chưa có món'}
              </div>
            </div>
          )}
          {/* Mobile floating View Cart banner */}
          {cartItems.length > 0 && (
            <div className="lg:hidden p-3 bg-[var(--brand-bg)] border-t-2 border-[var(--brand-fg)] sticky bottom-0 left-0 right-0 z-10 shrink-0">
              <button
                type="button"
                onClick={() => setMobileTab('cart')}
                className="w-full h-11 flex items-center justify-between px-4 rounded-xl font-black text-sm transition-all duration-200 border-2"
                style={{ background: ACCENT, color: '#fff', borderColor: FG, boxShadow: `3px 3px 0px 0px ${FG}` }}
              >
                <span className="flex items-center gap-1.5">
                  <ShoppingCart size={15} strokeWidth={2.5} />
                  Xem giỏ hàng ({cartItems.length} món)
                </span>
                <span>{formatVND(total)}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ══ RIGHT — Cart + Payment ════════════════════════ */}
      <div className={`flex-col flex-1 min-h-0 min-w-0 ${mobileTab === 'cart' ? 'flex' : 'hidden'} lg:flex`} style={{ background: WHITE, borderLeft: `2px solid ${BORDER}` }}>

        {/* ── Cart Header ── */}
        <div className="px-4 py-3 shrink-0" style={{ borderBottom: `2px solid ${BORDER}`, background: WHITE }}>
          <div className="flex items-center justify-between">
            <div>
              <div className="font-bold text-base" style={{ color: FG, fontFamily: FONT_H }}>
                {currentOrder ? (
                  <span className="flex items-center gap-2">
                    <span style={{ color: MUTED, fontWeight: 500, fontSize: 13 }}>Đơn</span>
                    <span style={{ color: 'var(--brand-link)', fontFamily: FONT_H, fontSize: 15 }}>{currentOrder.orderNumber}</span>
                    {currentOrder.status === 'READY' && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border-2"
                        style={{ background: '#EDE9FE', color: '#7C3AED', borderColor: '#C4B5FD' }}>
                        Đã xong
                      </span>
                    )}
                    {currentOrder.status === 'SENT_TO_KITCHEN' && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border-2"
                        style={{ background: '#FEF3C7', color: '#D97706', borderColor: '#FCD34D' }}>
                        Đang chế biến
                      </span>
                    )}
                    {currentOrder.status === 'DRAFT' && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border-2"
                        style={{ background: '#F1F5F9', color: '#475569', borderColor: '#CBD5E1' }}>
                        Đơn nháp
                      </span>
                    )}
                    {currentOrder.status === 'PAID' && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border-2"
                        style={{ background: '#D1FAE5', color: '#059669', borderColor: '#A7F3D0' }}>
                        Đã thanh toán
                      </span>
                    )}
                    {currentOrder.status === 'CANCELLED' && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border-2"
                        style={{ background: '#FEE2E2', color: '#DC2626', borderColor: '#FCA5A5' }}>
                        Đã hủy
                      </span>
                    )}
                  </span>
                ) : <span>Đơn mới</span>}
              </div>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap" style={{ color: MUTED, fontSize: 12 }}>
                {table ? (
                  <span className="flex items-center gap-1"><Armchair size={11} /> <span>Bàn {table.tableNumber?.toUpperCase()}</span></span>
                ) : (
                  <span className="flex items-center gap-1"><ShoppingBag size={11} /> <span>Mang đi</span></span>
                )}
                {customers.map(c => (
                  <span key={c.id} className="flex items-center gap-1 bg-violet-50 text-violet-850 border border-violet-200 px-2 py-0.5 rounded-lg text-xs font-bold font-jakarta">
                    <User size={10} /> <span>{c.name}</span>
                    <button 
                      onClick={(e) => { e.stopPropagation(); removeCustomer(c.id); }}
                      className="ml-1 text-violet-400 hover:text-rose-500 font-black text-xs shrink-0 cursor-pointer"
                      title="Bỏ khách hàng khỏi đơn"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
            <div className="px-2.5 py-1 rounded-full text-xs font-bold border-2" style={{ background: 'var(--brand-tint)', borderColor: 'var(--brand-line)', color: ACCENT }}>
              <span>{`${cartItems.length} món`}</span>
            </div>
          </div>
        </div>

        {/* ── Cart Items ── */}
        {!showPayment && (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2 space-y-1.5" style={{ background: '#FAFAFA' }}>
            {customers.length === 0 && !hideCustomerSuggest && (
              <div 
                className="border-2 border-dashed rounded-xl p-3 mb-2 flex items-center justify-between gap-2 text-xs font-semibold transition-all duration-200"
                style={{ 
                  background: '#F5F3FF', 
                  borderColor: '#C4B5FD', 
                  color: 'var(--brand-link)',
                  boxShadow: '2px 2px 0px 0px var(--brand-border)'
                }}
              >
                <div className="flex items-center gap-2">
                  <User size={14} className="text-violet-500 shrink-0" />
                  <span>Chọn khách hàng để lưu đơn vào lịch sử mua hàng.</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button 
                    onClick={() => setShowCustomer(true)}
                    className="px-2.5 py-1 text-white rounded-lg font-bold transition text-[11px] border border-slate-800"
                    style={{ background: ACCENT, boxShadow: '1.5px 1.5px 0px 0px var(--brand-shadow)' }}
                  >
                    Chọn
                  </button>
                  <button 
                    onClick={() => setHideCustomerSuggest(true)}
                    className="w-5 h-5 rounded flex items-center justify-center text-violet-400 hover:text-violet-750 hover:bg-violet-100 transition shrink-0"
                    title="Ẩn gợi ý"
                  >
                    <X size={12} strokeWidth={2.5} />
                  </button>
                </div>
              </div>
            )}
            {cartItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full min-h-[180px] text-center gap-3">
                <div className="w-16 h-16 rounded-2xl flex items-center justify-center border-2" style={{ background: WHITE, borderColor: BORDER, boxShadow: `4px 4px 0px 0px ${BORDER}` }}>
                  <ShoppingCart size={28} style={{ color: BORDER }} />
                </div>
                <div>
                  <div className="font-bold text-sm" style={{ color: MUTED, fontFamily: FONT_H }}>Giỏ hàng trống</div>
                  <div className="text-xs mt-0.5" style={{ color: '#CBD5E1' }}>Chạm vào món để thêm vào giỏ</div>
                </div>
              </div>
            ) : (
              cartItems.map((item, idx) => {

                return (
                  <div key={JSON.stringify([item.productId, item.note ?? ''])}
                    className="grid grid-cols-[6px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-2 px-3 py-2.5 rounded-xl"
                    style={{ background: WHITE, border: `2px solid ${BORDER}`, boxShadow: `3px 3px 0px 0px ${BORDER}` }}>
                    {/* Color bar */}
                    <div className="w-1.5 h-8 rounded-full shrink-0" style={{ background: 'var(--brand-link)' }} />
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-sm truncate" style={{ color: FG, fontFamily: FONT_H }}>{item.name}</div>
                      {availability.some(row => row.productId === item.productId && row.variant) && <select
                        className="my-1 max-w-full rounded-lg border p-1 text-sm"
                        aria-label={'Phiên bản ' + item.name}
                        value={/^\[BOM:([^\]]+)\]/.exec(item.note || '')?.[1] || ''}
                        onChange={event => {
                          const variant = event.target.value;
                          const plain = (item.note || '').replace(/^\[BOM:[^\]]+\]\s*/, '');
                          const note = variant ? ('[BOM:' + variant + '] ' + plain).trim() : plain;
                          if (note.length > 160) return toast.error('Hãy rút ngắn ghi chú.');
                          if (cartItems.some(other => other !== item && other.productId === item.productId && (other.note || '') === note)) return toast.error('Phiên bản này đã có trong giỏ. Hãy sửa số lượng trên dòng đó.');
                          setCartItems(prev => prev.map(other => other === item ? {...other, note} : other));
                        }}>
                        {!availability.some(row => row.productId === item.productId && !row.variant) && <option value="" disabled>Chọn phiên bản</option>}
                        {availability.filter(row => row.productId === item.productId).map(row =>
                          <option key={row.variant} value={row.variant}>{row.variant || 'Tiêu chuẩn'} · {row.available} phần</option>)}
                      </select>}
                      {item.note && <p className="mt-0.5 break-words text-xs font-semibold text-amber-800">{item.note}</p>}
                      <div className="text-xs mt-0.5 flex gap-1.5 flex-wrap" style={{ color: MUTED }}>
                        <span>{formatVND(item.price)} / phần</span>
                        {parseFloat(item.tax || 0) > 0 && (
                          <span className="text-emerald-600 font-medium">
                            · Thuế {item.tax}% ({formatVND(((item.price * item.quantity) * (parseFloat(item.tax || 0) / 100)))})
                          </span>
                        )}
                      </div>
                    </div>
                    <button type="button" aria-label={`Xóa ${item.name} khỏi giỏ`} onClick={() => removeItem(idx)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center transition opacity-40 hover:opacity-100"
                      style={{ color: '#EF4444' }}>
                      <X size={14} />
                    </button>
                    <CartQuantity name={item.name} quantity={item.quantity} price={item.price} onChange={value => updateQty(idx, value)} />
                  </div>
                );
              })
            )}

            {/* Recommendations and discounts scroll after the order lines. */}
            <SuggestedProducts items={cartItems} products={products} onAdd={addToCart} />

            {activePromos.map((promo, i) => (
              <div key={i} className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm border-2"
                style={{ background: `${EMERALD}15`, borderColor: `${EMERALD}50`, color: '#059669' }}>
                <Sparkles size={13} />
                <span className="flex-1 font-semibold">{promo.name}</span>
                <span className="font-black">-{formatVND(promo.discount)}</span>
              </div>
            ))}

            {couponData && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm mb-1 border-2"
                style={{ background: 'var(--brand-tint)', borderColor: 'var(--brand-line)', color: 'var(--brand-link)' }}>
                <Ticket size={13} />
                <span className="flex-1 font-semibold">Mã giảm giá: {couponData.code}</span>
                {couponReady && <span className="font-black">-{formatVND(couponDiscountAmt)}</span>}
                <button onClick={() => setCouponData(null)} aria-label="Bỏ mã giảm giá" style={{ color: '#EF4444' }}><X size={13} /></button>
              </div>
            )}
            {couponData && !couponReady && <p className="mb-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
              {couponError || 'Đang kiểm tra điều kiện mã giảm giá…'}
              {couponError && <button type="button" onClick={() => setShowCoupon(true)} className="ml-2 font-bold underline">Kiểm tra lại</button>}
            </p>}
          </div>
        )}

        {/* ── Order Totals ── */}
        {!showPayment && (
          <div className="px-3 pb-2 shrink-0">
            <div className="rounded-xl p-3 space-y-1.5 border-2" style={{ background: WHITE, borderColor: BORDER, boxShadow: '4px 4px 0px 0px var(--brand-border)' }}>
              <div className="flex justify-between text-sm" style={{ color: MUTED }}>
                <span>Tạm tính</span><span style={{ color: FG, fontWeight: 600 }}>{formatVND(subtotal)}</span>
              </div>
              {totalDiscount > 0 && (
                <div className="flex justify-between text-sm">
                  <span style={{ color: MUTED }}>Giảm giá</span>
                  <span style={{ color: '#059669', fontWeight: 700 }}>-{formatVND(totalDiscount)}</span>
                </div>
              )}
              {taxBreakdown.map(({ rate, amount }) => (
                <div key={rate} className="flex justify-between text-sm" style={{ color: MUTED }}>
                  <span>Thuế ({rate}%)</span><span style={{ color: FG, fontWeight: 600 }}>{formatVND(amount)}</span>
                </div>
              ))}
              <div className="flex justify-between items-center pt-1.5 mt-1" style={{ borderTop: `2px solid ${BORDER}` }}>
                <span className="font-black text-base" style={{ color: FG, fontFamily: FONT_H }}>Tổng cộng</span>
                <span className="font-black text-xl" style={{ color: ACCENT }}>{formatVND(total)}</span>
              </div>
            </div>
          </div>
        )}

        {/* ── Action Buttons ── */}
        {!showPayment && (
          <div className="px-3 pb-3 grid grid-cols-2 gap-2 shrink-0">
            <button onClick={() => setShowCustomer(true)}
              className="h-11 flex items-center justify-center gap-1.5 rounded-xl text-sm font-bold transition-all duration-200 border-2"
              style={customers.length > 0
                ? { background: 'var(--brand-tint)', color: 'var(--brand-link)', borderColor: ACCENT, boxShadow: `2px 2px 0px 0px ${FG}` }
                : { background: WHITE, color: MUTED, borderColor: BORDER }}>
              <User size={14} strokeWidth={2.5} />
              <span>
                {customers.length === 0
                  ? 'Khách hàng'
                  : customers.length === 1
                  ? customers[0].name.split(' ')[0]
                  : `${customers[0].name.split(' ')[0]} (+${customers.length - 1})`}
              </span>
            </button>
            <button onClick={() => setShowCoupon(true)}
              className="h-11 flex items-center justify-center gap-1.5 rounded-xl text-sm font-bold transition-all duration-200 border-2"
              style={coupon
                ? { background: 'var(--brand-tint)', color: 'var(--brand-link)', borderColor: ACCENT, boxShadow: `2px 2px 0px 0px ${FG}` }
                : { background: WHITE, color: MUTED, borderColor: BORDER }}>
              <Ticket size={14} strokeWidth={2.5} />
              <span>{coupon ? coupon.code : 'Mã giảm giá'}</span>
            </button>
            <button onClick={handleSendKitchen} disabled={kitchenLoading || !cartItems.length}
              className="h-11 flex items-center justify-center gap-1.5 rounded-xl text-sm font-black transition-all duration-200 border-2 disabled:opacity-40"
              style={{ background: '#EFF6FF', color: '#1D4ED8', borderColor: '#BFDBFE', boxShadow: `2px 2px 0px 0px ${FG}` }}>
              {kitchenLoading ? <Loader2 size={14} className="animate-spin" /> : <ChefHat size={14} strokeWidth={2.5} />}
              <span>Gửi pha chế</span>
            </button>
            <button onClick={() => {
              setShowPayment(true);
            }} disabled={!cartItems.length}
              className="h-11 flex items-center justify-center gap-1.5 rounded-xl font-black text-sm transition-all duration-200 border-2 disabled:opacity-40"
              style={{ background: ACCENT, color: '#fff', borderColor: FG, boxShadow: `3px 3px 0px 0px ${FG}` }}>
              <CreditCard size={14} strokeWidth={2.5} />
              <span>{cartItems.length > 0 ? `Thu tiền ${formatVND(total)}` : 'Thu tiền'}</span>
            </button>
          </div>
        )}

        {/* ══ Payment Panel ══ */}
        {showPayment && (
          <div className="min-h-0 flex-1 flex flex-col overflow-hidden" style={{ background: WHITE }}>
            <div className="flex items-center justify-between px-4 py-3 shrink-0" style={{ borderBottom: `2px solid ${BORDER}` }}>
              <div>
                <div className="font-black text-base" style={{ color: FG, fontFamily: FONT_H }}>Thanh toán</div>
                <div className="text-3xl font-black mt-0.5" style={{ color: 'var(--brand-link)', fontFamily: FONT_H }}>{formatVND(total)}</div>
                {table && <div className="text-xs mt-0.5 font-semibold" style={{ color: MUTED }}>Bàn {table.tableNumber.toUpperCase()}</div>}
              </div>
              <button onClick={closePayment} aria-label="Đóng thanh toán"
                className="w-9 h-9 rounded-xl flex items-center justify-center transition border-2"
                style={{ background: WHITE, color: MUTED, borderColor: BORDER }}>
                <X size={16} strokeWidth={2.5} />
              </button>
            </div>

            {/* Split billing header toggle */}
            <div className="px-4 py-2.5 shrink-0 border-b-2 border-slate-100 flex gap-2" style={{ background: 'var(--brand-bg)' }}>
              <button
                type="button"
                onClick={() => setIsSplit(false)}
                className={`flex-1 py-2 rounded-xl text-xs font-black border-2 transition ${!isSplit ? 'bg-violet-600 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200'}`}
                style={{ boxShadow: !isSplit ? 'var(--pop-shadow-sm)' : 'none', fontFamily: FONT_H }}
              >
                Trả toàn bộ
              </button>
              <button
                type="button"
                onClick={() => setIsSplit(true)}
                className={`flex-1 py-2 rounded-xl text-xs font-black border-2 transition ${isSplit ? 'bg-violet-600 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200'}`}
                style={{ boxShadow: isSplit ? 'var(--pop-shadow-sm)' : 'none', fontFamily: FONT_H }}
              >
                Chia hóa đơn
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-3 pt-3">
              {!isSplit ? (
                <>
                  <div className="text-xs font-black uppercase tracking-wider mb-2" style={{ color: MUTED, fontFamily: FONT_H }}>Phương thức thanh toán</div>
                  {paymentMethods.map(m => (
                    <button key={m.id} onClick={() => setPayMethod(m.name)}
                      className="w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 border-2"
                      style={payMethod === m.name
                        ? { borderColor: ACCENT, background: 'var(--brand-tint)', boxShadow: `3px 3px 0px 0px ${FG}` }
                        : { borderColor: BORDER, background: WHITE }}>
                      <div className="w-9 h-9 rounded-xl flex items-center justify-center border-2" style={{ background: payMethod === m.name ? ACCENT : '#F8FAFC', borderColor: payMethod === m.name ? FG : BORDER }}>
                        {m.name === 'CASH' ? <Wallet size={16} strokeWidth={2.5} color={payMethod === m.name ? '#fff' : MUTED} /> : <CreditCard size={16} strokeWidth={2.5} color={payMethod === m.name ? '#fff' : MUTED} />}
                      </div>
                      <span className="font-bold" style={{ color: FG, fontFamily: FONT_H }}>
                        {m.name === 'CASH' ? 'Tiền mặt' : 'Thẻ / Thanh toán điện tử'}
                      </span>
                      {payMethod === m.name && <Check size={18} strokeWidth={3} className="ml-auto" style={{ color: ACCENT }} />}
                    </button>
                  ))}

                  {payMethod === 'CASH' && (
                    <div className="rounded-xl p-3 space-y-2 border-2" style={{ background: WHITE, borderColor: BORDER }}>
                      <label className="block text-xs font-black uppercase tracking-wide" style={{ color: MUTED, fontFamily: FONT_H }}>Tiền khách đưa (VND)</label>
                      <input type="number" aria-label="Tiền khách đưa (VND)" inputMode="numeric" min="0" step="1" value={cashReceived} onChange={e => setCashReceived(e.target.value)}
                        placeholder={String(total)}
                        className="w-full rounded-xl px-3 py-2.5 text-lg tabular-nums font-bold focus:outline-none border-2 transition"
                        style={{ background: '#F8FAFC', borderColor: BORDER, color: FG }}
                        onFocus={e => { e.target.style.borderColor = ACCENT; e.target.style.boxShadow = `4px 4px 0px 0px ${ACCENT}`; }}
                        onBlur={e => { e.target.style.borderColor = BORDER; e.target.style.boxShadow = 'none'; }} />
                      {cashChange !== null && cashChange >= 0 && (
                        <div className="flex justify-between rounded-xl px-3 py-2 border-2"
                          style={{ background: `${EMERALD}15`, borderColor: `${EMERALD}60` }}>
                          <span className="text-sm font-bold" style={{ color: '#059669' }}>Tiền thừa</span>
                          <span className="font-black" style={{ color: '#059669' }}>{formatVND(cashChange)}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {payMethod === 'CARD' && (
                    <div className="rounded-xl p-3 border-2" style={{ background: WHITE, borderColor: BORDER }}>
                      <label className="block text-xs font-black uppercase tracking-wide mb-2" style={{ color: MUTED, fontFamily: FONT_H }}>Mã giao dịch (không bắt buộc)</label>
                      <input aria-label="Mã giao dịch (không bắt buộc)" value={cardRef} onChange={e => setCardRef(e.target.value)} placeholder="VD: TXN-1234567"
                        className="w-full rounded-xl px-3 py-2.5 focus:outline-none border-2 transition tabular-nums"
                        style={{ background: '#F8FAFC', borderColor: BORDER, color: FG }}
                        onFocus={e => { e.target.style.borderColor = ACCENT; e.target.style.boxShadow = `4px 4px 0px 0px ${ACCENT}`; }}
                        onBlur={e => { e.target.style.borderColor = BORDER; e.target.style.boxShadow = 'none'; }} />
                    </div>
                  )}

                </>
              ) : (
                <>
                  <div className="flex gap-2 p-1 bg-slate-100 border-2 border-slate-800 rounded-xl mb-3">
                    <button
                      type="button"
                      onClick={() => { setSplitMode('equal'); setPaidSplits([]); setActiveSplitIdx(null); }}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-black transition ${splitMode === 'equal' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:text-slate-800'}`}
                      style={{ fontFamily: FONT_H }}
                    >
                      Chia đều
                    </button>
                    <button
                      type="button"
                      onClick={() => { setSplitMode('item'); setPaidSplits([]); setActiveSplitIdx(null); }}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-black transition ${splitMode === 'item' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:text-slate-800'}`}
                      style={{ fontFamily: FONT_H }}
                    >
                      Chia theo món
                    </button>
                  </div>

                  {splitMode === 'equal' ? (
                    <div className="flex items-center justify-between p-3 bg-white border-2 border-slate-850 rounded-2xl mb-4" style={{ boxShadow: 'var(--pop-shadow-sm)' }}>
                      <span className="text-xs font-bold text-slate-700">Số khách</span>
                      <div className="flex items-center gap-2">
                        <button type="button" aria-label="Giảm số khách" onClick={() => { setEqualCount(c => Math.max(2, c - 1)); setPaidSplits([]); setActiveSplitIdx(null); }} className="w-8 h-8 rounded-lg border-2 border-slate-800 flex items-center justify-center font-black">-</button>
                        <span className="w-8 text-center font-black text-sm">{equalCount}</span>
                        <button type="button" aria-label="Tăng số khách" onClick={() => { setEqualCount(c => Math.min(10, c + 1)); setPaidSplits([]); setActiveSplitIdx(null); }} className="w-8 h-8 rounded-lg border-2 border-slate-800 bg-slate-800 text-white flex items-center justify-center font-black">+</button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2 mb-4">
                      <div className="text-xs font-bold text-slate-500 mb-1">Chọn khách thanh toán cho từng món</div>
                      {cartItems.map((item, itemIdx) => {
                        const guestIdx = getAssignedGuest(itemIdx);
                        return (
                          <div key={itemIdx} className="flex items-center justify-between p-2.5 bg-white border-2 border-slate-200 rounded-xl text-xs" style={{ boxShadow: 'var(--pop-shadow-sm)' }}>
                            <div className="truncate pr-2 font-medium text-slate-800 flex flex-col">
                              <span>{item.name} <span className="text-slate-400">× {item.quantity}</span></span>
                              {item.note && <span className="text-xs text-amber-800">{item.note}</span>}
                              {parseFloat(item.tax || 0) > 0 && (
                                <span className="text-[10px] text-emerald-600 font-bold leading-none mt-0.5">
                                  Thuế {item.tax}% ({formatVND(((item.price * item.quantity) * (parseFloat(item.tax || 0) / 100)))})
                                </span>
                              )}
                            </div>
                            <select
                              aria-label={`Khách thanh toán món ${item.name}`}
                              value={guestIdx}
                              onChange={e => {
                                setItemAssignments(prev => ({ ...prev, [itemIdx]: parseInt(e.target.value) }));
                                setPaidSplits([]);
                                setActiveSplitIdx(null);
                              }}
                              className="bg-slate-50 border-2 border-slate-300 rounded-lg px-2 py-1 focus:outline-none focus:border-slate-800 font-semibold text-slate-700"
                            >
                              {Array.from({ length: numGuests }).map((_, g) => (
                                <option key={g} value={g}>{getGuestName(g)}</option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Split parts list */}
                  <div className="space-y-2.5">
                    {payableParts.map(part => {
                      const payment = paidSplits[part.index];
                      return (
                        <div key={part.index} className="border-2 border-slate-800 rounded-2xl p-3 bg-white flex items-center justify-between" style={{ boxShadow: 'var(--pop-shadow-sm)' }}>
                          <div>
                            <div className="text-xs font-black uppercase tracking-wider text-slate-400" style={{ fontFamily: FONT_H }}>
                              {part.name}
                            </div>
                            <div className="text-lg font-black text-slate-800 mt-0.5">{formatVND(part.amount)}</div>
                          </div>
                          <div>
                            {payment?.amount === part.amount ? (
                              <div className="flex items-center gap-2">
                                <span className="px-2.5 py-1 bg-[#D1FAE5] text-emerald-800 border-2 border-emerald-300 rounded-lg text-[10px] font-black uppercase flex items-center gap-1">
                                  <Check size={11} strokeWidth={3} /> {paymentLabel(payment.method)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => resetSplitPayment(part.index)}
                                  className="w-7 h-7 flex items-center justify-center rounded-lg border-2 border-slate-200 text-rose-500 hover:border-slate-800 transition"
                                  title="Hủy ghi nhận thanh toán" aria-label="Hủy ghi nhận thanh toán"
                                >
                                  <X size={13} strokeWidth={2.5} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveSplitIdx(part.index);
                                  setPayMethod(null);
                                  setCashReceived('');
                                  setCardRef('');
                                }}
                                className="px-3 py-1.5 bg-violet-600 text-white border-2 border-slate-800 rounded-xl text-xs font-black hover:bg-violet-700 transition"
                                style={{ boxShadow: '2px 2px 0px 0px var(--brand-shadow)', fontFamily: FONT_H }}
                              >
                                Thu phần này
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Active split sub-modal */}
                  {activeSplit && (
                    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-55 flex items-center justify-center p-4">
                      <div className="bg-white border-2 border-slate-800 rounded-2xl w-full max-w-sm p-5 space-y-4" style={{ boxShadow: 'var(--pop-shadow-lg)' }}>
                        <div className="flex justify-between items-center pb-2 border-b-2">
                          <div>
                            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400" style={{ fontFamily: FONT_H }}>Thu tiền phần này</div>
                            <div className="text-base font-black text-slate-850" style={{ fontFamily: FONT_H }}>
                              {activeSplit.name}
                            </div>
                          </div>
                          <div className="text-xl font-black text-violet-600">
                            {formatVND(activeSplitAmount)}
                          </div>
                        </div>

                        <div className="text-xs font-black uppercase tracking-wider text-slate-500 mb-1" style={{ fontFamily: FONT_H }}>Chọn phương thức</div>
                        <div className="grid grid-cols-2 gap-2">
                          {paymentMethods.map(({ name: m }) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setPayMethod(m)}
                              className={`py-2 rounded-xl text-xs font-black border-2 transition ${payMethod === m ? 'bg-violet-600 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200'}`}
                              style={{ boxShadow: payMethod === m ? 'var(--pop-shadow-sm)' : 'none', fontFamily: FONT_H }}
                            >
                              {m === 'CASH' ? 'Tiền mặt' : 'Thẻ'}
                            </button>
                          ))}
                        </div>

                        {payMethod === 'CASH' && (
                          <div className="space-y-1.5">
                            <label className="block text-[10px] font-black uppercase tracking-wide text-slate-400" style={{ fontFamily: FONT_H }}>Tiền khách đưa (VND)</label>
                            <input
                              type="number"
                              inputMode="numeric"
                              aria-label="Tiền khách đưa (VND)"
                              min="0" step="1"
                              value={cashReceived}
                              placeholder={String(activeSplitAmount)}
                              onChange={e => setCashReceived(e.target.value)}
                              className="w-full rounded-xl px-3 py-2 text-sm font-bold focus:outline-none border-2 transition bg-slate-50 border-slate-200 tabular-nums"
                            />
                            {cashReceived && (
                              <div className="flex justify-between text-xs font-bold text-emerald-600 bg-[#D1FAE5] px-2.5 py-1.5 rounded-lg border-2 border-emerald-350">
                                <span>Tiền thừa</span>
                                <span>{formatVND(Math.max(0, Number(cashReceived) - activeSplitAmount))}</span>
                              </div>
                            )}
                          </div>
                        )}

                        {payMethod === 'CARD' && (
                          <div className="space-y-1.5">
                            <label className="block text-[10px] font-black uppercase tracking-wide text-slate-400" style={{ fontFamily: FONT_H }}>Mã giao dịch</label>
                            <input
                              aria-label="Mã giao dịch"
                              placeholder="VD: TXN-123456"
                              value={cardRef}
                              onChange={e => setCardRef(e.target.value)}
                              className="w-full rounded-xl px-3 py-2 text-sm focus:outline-none border-2 transition bg-slate-50 border-slate-200 tabular-nums"
                            />
                          </div>
                        )}


                        <div className="flex gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => { setActiveSplitIdx(null); setPayMethod(null); setCashReceived(''); setCardRef(''); }}
                            className="flex-1 py-2 bg-white hover:bg-slate-50 text-slate-800 border-2 border-slate-800 rounded-xl font-bold transition text-xs shadow-pop-sm"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={!payMethod || invalidCash || activeSplitAmount <= 0}
                            onClick={() => {
                              const reference = payMethod === 'CARD'
                                ? cardRef
                                : `Tiền thừa: ${formatVND(Math.max(0, Number(cashReceived) - activeSplitAmount))}`;
                              confirmSplitPayment(payMethod, reference);
                              setPayMethod(null);
                              setCashReceived('');
                              setCardRef('');
                            }}
                            className="flex-1 py-2 bg-violet-600 text-white border-2 border-slate-800 rounded-xl font-black transition text-xs shadow-pop-sm disabled:opacity-50"
                          >
                            Xác nhận đã thu
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Checkout Action Button */}
            <div className="px-4 pb-4 shrink-0">
              {isSplit ? (
                <button onClick={handlePay} disabled={payLoading || !isSplitFullyPaid}
                  className="w-full h-14 rounded-xl font-black text-base transition-all duration-200 disabled:opacity-40 flex items-center justify-center gap-2 border-2"
                  style={{ background: ACCENT, color: '#fff', borderColor: FG, boxShadow: `4px 4px 0px 0px ${FG}`, fontFamily: FONT_H }}>
                  {payLoading ? (
                    <><Loader2 size={18} className="animate-spin" /><span>Đang xử lý…</span></>
                  ) : (
                    <><CheckCircle2 size={18} strokeWidth={2.5} /><span>Hoàn tất thanh toán · {formatVND(total)}</span></>
                  )}
                </button>
              ) : (
                <button onClick={handlePay} disabled={payLoading || !payMethod || invalidCash}
                  className="w-full h-14 rounded-xl font-black text-base transition-all duration-200 disabled:opacity-40 flex items-center justify-center gap-2 border-2"
                  style={{ background: ACCENT, color: '#fff', borderColor: FG, boxShadow: `4px 4px 0px 0px ${FG}`, fontFamily: FONT_H }}>
                  {payLoading ? (
                    <><Loader2 size={18} className="animate-spin" /><span>Đang xử lý…</span></>
                  ) : (
                    <><CheckCircle2 size={18} strokeWidth={2.5} /><span>Hoàn tất thanh toán · {formatVND(total)}</span></>
                  )}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Modals ── */}
      {showVoiceOrder && (
        <VoiceOrder
          key={chatKey ?? table?.id ?? 'takeaway'}
          chatKey={chatKey}
          shift={session?.id}
          table={table?.tableNumber ? `Bàn ${table.tableNumber}` : 'Mang đi'}
          cart={cartItems}
          products={products}
          docked={wide}
          onClose={() => setAssistantOpen(false)}
          onApply={nextCart => {
            setCartItems(items => items === cartItems ? nextCart : items);
            setMobileTab('cart');
          }}
        />
      )}
      {choosing && <Modal title={choosing.name} onClose={() => setChoosing(null)}>
        {availability.filter(row => row.productId === choosing.id).map(row =>
          <button key={row.variant} type="button" disabled={!row.available && !currentOrder?.id}
            className="flex justify-between w-full p-3 border rounded-xl mb-2 disabled:opacity-50"
            onClick={() => { addToCart(choosing, row); setChoosing(null); }}>
            <strong>{row.variant || 'Tiêu chuẩn'}</strong><span>Còn {row.available} phần</span>
          </button>)}
      </Modal>}
      {showCoupon && <CouponModal coupon={coupon ? { ...coupon, studentVerified } : null} contextKey={couponContextKey}
        context={{ ...JSON.parse(couponContextKey), orderId: couponOrderId }}
        onApply={value => {
          setCoupon({ ...value, verifiedCustomers });
          setCouponFailure(null);
        }} onClose={() => setShowCoupon(false)} />}
      {showCustomer && (
        <CustomerModal
          onAssign={(c) => {
            assignCustomer(c);
            setShowCustomer(false);
          }}
          onClose={() => {
            setShowCustomer(false);
          }}
        />
      )}
      {showReceipt && paidOrder && (
        <ReceiptModal order={paidOrder} onClose={handleNewOrder} onNewOrder={handleNewOrder} />
      )}
    </div>
  );
}
