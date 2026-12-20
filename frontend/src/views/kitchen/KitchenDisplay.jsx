import { searchText } from '../../utils/search';
import VoiceOrder from '../../components/pos/VoiceOrder';
import ThemeToggle from '../../components/ThemeToggle';
import { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { useAuthStore } from '../../store/authStore';
import api from '../../api/client';
import toast from 'react-hot-toast';
import { Coffee, Flame, Clock, CheckCircle2, Utensils, Loader2, Check, AlertCircle, AlertTriangle, ShoppingBag, RotateCcw, ChefHat } from 'lucide-react';

/* ─────────────────────────────────────────────────────────
   HELPERS
───────────────────────────────────────────────────────── */
const STAGES = ['TO_COOK', 'PREPARING', 'COMPLETED'];

const STAGE_META = {
  TO_COOK: {
    label: 'Chờ pha chế',
    color: '#F43F5E',
    bg: 'bg-[#673b27]',
    border: 'border-rose-200',
    ring: 'ring-rose-500',
    next: 'Đang pha chế',
    icon: Flame,
  },
  PREPARING: {
    label: 'Đang pha chế',
    color: '#EAB308',
    bg: 'bg-[#925328]',
    border: 'border-amber-200',
    ring: 'ring-amber-500',
    next: 'Đã hoàn tất',
    icon: Clock,
  },
  COMPLETED: {
    label: 'Đã hoàn tất',
    color: '#10B981',
    bg: 'bg-[#426452]',
    border: 'border-emerald-200',
    ring: 'ring-emerald-500',
    next: null,
    icon: CheckCircle2,
  },
};
const useOrderTimer = (createdAt, completedAt = null) => {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const created = new Date(createdAt).getTime();
    const finished = completedAt ? new Date(completedAt).getTime() : null;
    const update = () => {
      const diff = Math.floor(((finished || Date.now()) - created) / 1000);
      setElapsed(diff);
    };
    update();
    if (finished) return undefined;
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [createdAt, completedAt]);

  const minutes = Math.floor(elapsed / 60);
  const seconds = elapsed % 60;
  const display = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  const color =
    minutes < 10 ? 'text-emerald-600' :
      minutes < 15 ? 'text-amber-500 font-bold' :
        'text-rose-500 font-extrabold animate-pulse';

  const urgentBorder =
    minutes >= 15 ? 'border-rose-500' :
      minutes >= 10 ? 'border-amber-500' : 'border-slate-800';

  return { display, color, urgentBorder, minutes };
};

function TicketCard({ ticket, onStageUpdate, onItemToggle }) {
  const timer = useOrderTimer(ticket.createdAt, ticket.claimedAt);
  const order = ticket.order || {};
  const lines = order.lines || [];

  const kdsLines = lines.filter(l => !l.product || l.product.showOnKds);
  const totalItems = kdsLines.length;
  const completedItems = kdsLines.filter(l => l.kdsStatus === 'DONE').length;
  const progressPercent = totalItems > 0 ? (completedItems / totalItems) * 100 : 0;
  const isDineIn = !!order.table;

  return (
    <div
      className="bg-white rounded-xl border-2 overflow-hidden transition-all duration-300 flex flex-col"
      style={{
        borderColor: timer.minutes >= 15 ? '#EF4444' : timer.minutes >= 10 ? '#F59E0B' : 'var(--brand-fg)',
        boxShadow: timer.minutes >= 15 ? '6px 6px 0px 0px #EF4444' : timer.minutes >= 10 ? '5px 5px 0px 0px #F59E0B' : 'var(--pop-shadow-sm)',
      }}
    >
      {/* Ticket Header */}
      <div className="p-4 border-b-2 border-slate-100 font-jakarta bg-slate-50/50">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-slate-800 font-black text-xl font-outfit">
                #{order.orderNumber || '—'}
              </span>
              
              {isDineIn ? (
                <span className="flex items-center gap-1 bg-[var(--brand-tint)] border border-brand-border text-brand-link text-xs font-black px-2 py-0.5 rounded-lg font-outfit">
                  <Utensils size={10} strokeWidth={3} />
                  Bàn {order.table.tableNumber.toUpperCase()}
                </span>
              ) : (
                <span className="flex items-center gap-1 bg-orange-100 border border-orange-300 text-orange-800 text-xs font-black px-2 py-0.5 rounded-lg font-outfit">
                  <ShoppingBag size={10} strokeWidth={3} />
                  Mang đi
                </span>
              )}
            </div>
            
            {order.customer && (
              <div className="text-xs text-slate-500 font-bold mt-1">
                Khách: {order.customer.name}
              </div>
            )}
          </div>

          <div className="text-right flex-shrink-0">
            <div className={`font-mono font-black text-2xl leading-none ${timer.color}`}>
              {timer.display}
            </div>
            <div className="text-[10px] text-slate-400 font-bold mt-1 flex items-center justify-end gap-1">
              {timer.minutes < 10 ? (
                <>
                  <Check size={12} className="text-emerald-500" />
                  <span className="text-emerald-600">Đúng giờ</span>
                </>
              ) : timer.minutes < 15 ? (
                <>
                  <AlertTriangle size={12} className="text-amber-500" />
                  <span className="text-amber-600">Sắp trễ</span>
                </>
              ) : (
                <>
                  <AlertCircle size={12} className="text-rose-500 animate-pulse" />
                  <span className="text-rose-600 font-extrabold animate-pulse">Khẩn cấp!</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Progress Bar */}
      {totalItems > 0 && (
        <div className="w-full bg-slate-100 h-1.5 border-b border-slate-200">
          <div 
            className="h-full bg-brand-accent transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      )}
      
      {/* Progress stats */}
      <div className="px-4 py-1.5 bg-slate-50/20 border-b border-slate-100 flex justify-between items-center text-[11px] font-bold text-slate-500 font-outfit">
        <span>MÓN ĐÃ CHẾ BIẾN</span>
        <span className="text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">
          {completedItems}/{totalItems}
        </span>
      </div>

      {/* Items */}
      <div className="border-t border-slate-100">
        {kdsLines.map(line => {
          const isDone = line.kdsStatus === 'DONE';
          return (
            <div
              key={line.id}
              onClick={() => onItemToggle(ticket.id, line.id)}
              className={`flex items-center gap-3 px-4 py-2.5 transition border-b border-slate-100 font-jakarta select-none
                          ${isDone ? 'opacity-45 bg-slate-50/50 cursor-pointer hover:opacity-75' : 'hover:bg-[var(--brand-tint)] cursor-pointer'}`}
            >
              <div className={`w-5 h-5 rounded border-2 flex-shrink-0
                               flex items-center justify-center transition border-slate-800
                               ${isDone
                  ? 'bg-emerald-500 border-emerald-500'
                  : 'bg-white'}`}>
                {isDone && (
                  <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
                    <path d="M1 4L3.5 6.5L9 1" stroke="white" strokeWidth="2.5"
                      strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </div>
              <span className={`min-w-0 flex-1 break-words text-sm font-bold transition
                               ${isDone
                  ? 'line-through text-slate-400 font-medium'
                  : 'text-slate-700'}`}>
                {line.product?.name || '—'}
                {line.note && <span className="mt-0.5 block text-xs font-semibold text-amber-800">{line.note}</span>}
              </span>
              <span className={`font-black text-sm font-outfit
                               ${isDone ? 'text-slate-400' : 'text-brand-link'}`}>
                ×{line.quantity}
              </span>
            </div>
          );
        })}
      </div>

      {/* Actions */}
      <div className="p-3 bg-slate-50/60 border-t border-slate-100 flex items-center gap-2">
        {ticket.stage === 'TO_COOK' && (
          <button
            onClick={() => onStageUpdate(ticket.id, 'PREPARING')}
            className="w-full flex items-center justify-center gap-1.5 bg-brand-accent hover:bg-[#69381f] text-white border-2 border-slate-800 py-1.5 px-3 rounded-xl font-black text-xs shadow-pop-sm transition active:scale-95 font-outfit"
          >
            <ChefHat size={14} strokeWidth={2.5} />
            Bắt đầu pha chế
          </button>
        )}

        {ticket.stage === 'PREPARING' && (
          <>
            <button
              onClick={() => onStageUpdate(ticket.id, 'TO_COOK')}
              title="Chuyển về chờ pha chế"
              className="flex items-center justify-center bg-white hover:bg-rose-50 text-rose-600 border-2 border-slate-800 p-2 rounded-xl text-xs shadow-pop-sm transition active:scale-95"
            >
              <RotateCcw size={14} strokeWidth={2.5} />
            </button>
            <button
              onClick={() => onStageUpdate(ticket.id, 'COMPLETED')}
              className="flex-1 flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-600 text-white border-2 border-slate-800 py-1.5 px-3 rounded-xl font-black text-xs shadow-pop-sm transition active:scale-95 font-outfit"
            >
              <Check size={14} strokeWidth={3} />
              Đánh dấu hoàn tất
            </button>
          </>
        )}

        {ticket.stage === 'COMPLETED' && (
          <button
            onClick={() => onStageUpdate(ticket.id, 'PREPARING')}
            className="w-full flex items-center justify-center gap-1.5 bg-white hover:bg-slate-100 text-slate-700 border-2 border-slate-800 py-1.5 px-3 rounded-xl font-black text-xs shadow-pop-sm transition active:scale-95 font-outfit"
          >
            <RotateCcw size={14} strokeWidth={2.5} />
            Chuyển về đang pha chế
          </button>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   KITCHEN DISPLAY — MAIN
───────────────────────────────────────────────────────── */
export default function KitchenDisplay() {
  const { user } = useAuthStore();
  const [stockChat, setStockChat] = useState(false);
  const [tickets, setTickets] = useState([]);
  const [clock, setClock] = useState(new Date());
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [categories, setCategories] = useState([]);
  const [soundEnabled] = useState(() => {
    const saved = localStorage.getItem('kds_sound_enabled');
    return saved !== null ? saved === 'true' : true;
  });
  const socketRef = useRef(null);
  const audioRef = useRef(null);
  const tickTimer = useRef(null);

  /* ── Clock ticker ── */
  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 1000);
    /* Re-render ageColor every minute */
    tickTimer.current = setInterval(() => setTickets(t => [...t]), 60000);
    return () => { clearInterval(id); clearInterval(tickTimer.current); };
  }, []);

  /* ── Notification sound ── */
  const playNotify = useCallback(() => {
    try {
      if (!soundEnabled) return;
      if (!audioRef.current) audioRef.current = new Audio('/notify.mp3');
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(() => { });
    } catch {
      // Audio may be unavailable while the kitchen display continues updating.
    }
  }, [soundEnabled]);

  /* ── Fetch initial tickets ── */
  useEffect(() => {
    api.get('/kds/tickets')
      .then(data => setTickets(data || []))
      .catch(() => toast.error('Không thể tải phiếu pha chế'))
      .finally(() => setLoading(false));
  }, []);

  /* ── Fetch categories on mount ── */
  useEffect(() => {
    api.get('/categories')
      .then(data => setCategories(data || []))
      .catch(() => toast.error('Không thể tải danh mục'));
  }, []);

  /* ── Socket.IO ── */
  useEffect(() => {
    const socketUrl = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api')
      .replace(/\/api\/?$/, '');
    const socket = io(socketUrl, {
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.emit('join-kds', user?.organizationId);

    socket.on('new-order', (ticket) => {
      setTickets(prev => {
        if (prev.find(t => t.id === ticket.id || t.orderId === ticket.orderId)) return prev;
        return [ticket, ...prev];
      });
      playNotify();
      toast('Đã nhận đơn mới!', { icon: <Utensils size={18} className="text-orange-400" />, duration: 3000, style: { background: 'var(--brand-card)', color: 'var(--brand-fg)', border: '1px solid var(--brand-border)' } });
    });

    socket.on('ticket-updated', (updated) => {
      setTickets(prev => prev.map(t => t.id === updated.id ? { ...t, ...updated } : t));
    });

    socket.on('ticket-served', ({ ticketId }) => {
      setTickets(prev => prev.filter(ticket => ticket.id !== ticketId));
    });

    socket.on('ticket-claimed', ({ ticketId, claimedAt }) => {
      setTickets(prev => prev.map(ticket => ticket.id === ticketId ? { ...ticket, claimedAt } : ticket));
    });

    socket.on('item-done', ({ ticketId, lineId }) => {
      setTickets(prev => prev.map(t => {
        if (t.id !== ticketId) return t;
        return {
          ...t,
          order: {
            ...t.order,
            lines: (t.order?.lines || []).map(l =>
              l.id === lineId ? { ...l, kdsStatus: 'DONE' } : l
            ),
          },
        };
      }));
    });

    socket.on('item-status-updated', ({ ticketId, lineId, kdsStatus }) => {
      setTickets(prev => prev.map(t => {
        if (t.id !== ticketId) return t;
        return {
          ...t,
          order: {
            ...t.order,
            lines: (t.order?.lines || []).map(l =>
              l.id === lineId ? { ...l, kdsStatus } : l
            ),
          },
        };
      }));
    });

    socket.on('order-paid', ({ orderId }) => {
      // Paid tickets still need preparation before their reservation can be consumed.
      setTickets(prev => prev.map(t =>
        t.orderId === orderId ? { ...t, order: {...t.order, status: 'PAID'} } : t
      ));
    });

    socket.on('order-cancelled', ({ orderId }) => {
      setTickets(prev => prev.filter(t => t.orderId !== orderId));
      toast('Đơn hàng đã hủy', {
        icon: <AlertCircle size={18} className="text-rose-400" />,
        duration: 3000,
        style: { background: 'var(--brand-card)', color: 'var(--brand-fg)', border: '1px solid var(--brand-border)' }
      });
    });

    return () => { socket.disconnect(); };
  }, [playNotify, user?.organizationId]);

  /* ── Stage Update ── */
  const handleStageUpdate = async (ticketId, stage) => {
    try {
      const updated = await api.put(`/kds/tickets/${ticketId}/stage`, { stage });
      setTickets(prev => prev.map(t => t.id === ticketId ? { ...t, ...updated } : t));
    } catch { toast.error('Không thể cập nhật trạng thái'); }
  };

  /* ── Item done toggle ── */
  const handleItemToggle = async (ticketId, lineId) => {
    try {
      const updatedLine = await api.put(`/kds/tickets/${ticketId}/items/${lineId}/done`);
      setTickets(prev => prev.map(t => {
        if (t.id !== ticketId) return t;
        return {
          ...t,
          order: {
            ...t.order,
            lines: (t.order?.lines || []).map(l =>
              l.id === lineId ? { ...l, kdsStatus: updatedLine.kdsStatus || (l.kdsStatus === 'DONE' ? 'PENDING' : 'DONE') } : l
            ),
          },
        };
      }));
    } catch { toast.error('Không thể cập nhật trạng thái món'); }
  };

  const toCookTickets = tickets.filter(t => t.stage === 'TO_COOK');
  const preparingTickets = tickets.filter(t => t.stage === 'PREPARING');
  const completedTickets = tickets.filter(t => t.stage === 'COMPLETED' && t.order?.status !== 'PAID');

  /* ── Filtered tickets logic ── */
  const dishQuery = searchText(searchTerm);
  const filteredTickets = (ticketsList) => {
    return ticketsList.filter(ticket => {
      const lines = ticket.order?.lines || [];

      const matchesSearch = !dishQuery || lines.some(l => searchText(l.product?.name).includes(dishQuery));

      const matchesCategory = filterCategory === '' ||
        lines.some(l =>
          l.product?.category?.name === filterCategory
        );

      return matchesSearch && matchesCategory;
    });
  };

  const totalActive = tickets.filter(t => t.stage !== 'COMPLETED').length;

  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex flex-col font-jakarta text-slate-800 bg-[var(--brand-bg)]">
      {/* ── Top Bar ─────────────────────────────────────────── */}
      <header className="bg-white border-b-2 border-slate-800 px-4 sm:px-6 py-3 flex flex-wrap items-center gap-2 sm:gap-4 shrink-0 shadow-[0_2px_0px_0px_var(--brand-shadow)]">
        {/* Back button */}
        <button
          onClick={() => navigate('/pos')}
          className="flex items-center gap-1.5 bg-white hover:bg-[var(--brand-tint)] text-slate-800 border-2 border-slate-800 px-3 py-1.5 rounded-xl text-sm font-bold shadow-pop-sm transition font-outfit"
        >
          ← Màn hình bán hàng
        </button>

        <div className="flex items-center gap-3">
          <span className="flex items-center gap-2 text-2xl font-black text-slate-800 font-outfit">
            <Coffee size={24} strokeWidth={2.5} className="text-brand-link" />
            Màn hình pha chế
          </span>
          {totalActive > 0 && (
            <span className="bg-rose-500 border-2 border-slate-800 text-white text-xs font-black px-2.5 py-1 rounded-full animate-pulse shadow-pop-sm">
              {totalActive} đơn đang xử lý
            </span>
          )}
        </div>

        {/* Live ticket count badge */}
        <div className="flex items-center gap-3 font-outfit">
          <span className="bg-rose-100 border-2 border-slate-800 text-rose-800 text-xs font-black px-2.5 py-1.5 rounded-xl shadow-pop-sm font-outfit">
            {toCookTickets.length} đơn chờ
          </span>
          <span className="bg-amber-100 border-2 border-slate-800 text-amber-800 text-xs font-black px-2.5 py-1.5 rounded-xl shadow-pop-sm font-outfit">
            {preparingTickets.length} đơn đang làm
          </span>
        </div>



        {/* Clock */}
        <div className="ml-auto text-right">
          <div className="text-slate-800 font-mono text-lg font-bold font-outfit">
            {clock.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </div>
          <div className="text-slate-500 text-xs mt-0.5">
            {clock.toLocaleDateString('vi-VN', { weekday: 'short', day: 'numeric', month: 'short' })}
          </div>
        </div>
        <button className="rounded-xl border px-3 py-2 font-bold" onClick={() => setStockChat(true)}>Trợ lý pha chế</button>
        {stockChat && <VoiceOrder inventoryKitchen serviceQueue chatKey={'kitchen-' + user.organizationId + '-' + user.id}
          cart={[]} products={[]} table="Pha chế" onClose={() => setStockChat(false)} />}
        <ThemeToggle compact />
      </header>

      {/* Filter Bar UI below the top nav bar */}
      <div className="flex gap-3 p-4 bg-white border-b-2 border-slate-800 font-jakarta shadow-[0_2px_0px_0px_var(--brand-shadow)]">
        <input
          type="text"
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
          placeholder="Tìm theo tên món…"
          className="flex-1 bg-white border-2 border-slate-800 text-slate-800
                     rounded-xl px-4 py-2 text-sm focus:outline-none
                     focus:border-brand-accent focus:shadow-[2px_2px_0px_0px_rgba(128,70,35,1)] transition-all font-medium"
        />
        <select
          value={filterCategory}
          onChange={e => setFilterCategory(e.target.value)}
          className="bg-white border-2 border-slate-800 text-slate-800
                     rounded-xl px-3 py-2 text-sm focus:outline-none
                     focus:border-brand-accent focus:shadow-[2px_2px_0px_0px_rgba(128,70,35,1)] transition-all font-bold"
        >
          <option value="">Tất cả danh mục</option>
          {categories.map(cat => (
            <option key={cat.id} value={cat.name}>{cat.name}</option>
          ))}
        </select>
        {(searchTerm || filterCategory) && (
          <button
            onClick={() => { setSearchTerm(''); setFilterCategory(''); }}
            className="bg-white hover:bg-[var(--brand-tint)] border-2 border-slate-800 text-slate-800 px-3 py-2 rounded-xl text-sm font-bold shadow-pop-sm transition font-outfit"
          >
            Xóa bộ lọc
          </button>
        )}
      </div>

      {/* ── Stage Columns ─────────────────────────────── */}
      {loading ? (
        <div className="flex-1 flex items-center justify-center text-slate-500 bg-[var(--brand-bg)] font-jakarta">
          <div className="text-center">
            <div className="flex justify-center mb-3">
              <Loader2 size={40} className="animate-spin text-slate-400" />
            </div>
            <div className="font-bold">Đang tải đơn pha chế…</div>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-hidden p-4 grid grid-cols-3 gap-6 bg-[var(--brand-bg)]">
          {STAGES.map(stage => {
            const meta = STAGE_META[stage];
            let stageTickets = [];
            if (stage === 'TO_COOK') stageTickets = filteredTickets(toCookTickets);
            if (stage === 'PREPARING') stageTickets = filteredTickets(preparingTickets);
            if (stage === 'COMPLETED') stageTickets = filteredTickets(completedTickets);
            return (
              <div key={stage} className="flex flex-col min-h-0">
                {/* Column header */}
                <div className={`flex items-center justify-between px-4 py-2.5 rounded-xl border-2 border-slate-800 mb-3 text-white ${meta.bg}`} style={{ boxShadow: 'var(--pop-shadow-sm)' }}>
                  <div className="flex items-center gap-2">
                    <meta.icon size={18} className="text-white" />
                    <span className="text-white font-bold text-sm uppercase tracking-wide font-outfit">{meta.label}</span>
                  </div>
                  <span className="bg-white border border-slate-800 text-slate-800 text-xs font-black w-6 h-6 rounded-full flex items-center justify-center font-outfit">
                    {stageTickets.length}
                  </span>
                </div>

                {/* Tickets list */}
                <div className="flex-1 overflow-y-auto space-y-4 pr-0.5 pb-4">
                  {stageTickets.length === 0 && (
                    <div className="border-2 border-dashed bg-white rounded-xl p-8 text-center border-slate-200 text-slate-500">
                      <div className="flex justify-center mb-2 text-slate-300">
                        <meta.icon size={32} />
                      </div>
                      <div className="text-sm font-semibold">Chưa có đơn</div>
                    </div>
                  )}
                  {stageTickets.map(ticket => (
                    <div
                      key={ticket.id}
                      className="transition-all duration-500 ease-in-out"
                      style={{ animation: 'slideIn 0.3s ease-out' }}
                    >
                      <TicketCard
                        ticket={ticket}
                        onStageUpdate={handleStageUpdate}
                        onItemToggle={handleItemToggle}
                      />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          {totalActive === 0 && filteredTickets(completedTickets).length === 0 && (
            <div className="col-span-full text-center pb-6">
              <div className="flex justify-center mb-4 text-emerald-500">
                <Utensils size={48} />
              </div>
              <div className="text-emerald-600 text-2xl font-black font-outfit">Đã pha chế xong tất cả đơn</div>
              <div className="text-slate-500 mt-2 font-medium">Đang chờ đơn mới…</div>
            </div>
          )}
        </div>
      )}

      {/* ── Keyframe styles ──────────────────────────── */}
      <style>{`
        @keyframes slideIn {
          from { opacity: 0; transform: translateY(-12px) scale(0.97); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes pulse-border {
          0%, 100% { border-color: rgba(239,68,68,0.7); box-shadow: 0 0 0 0 rgba(239,68,68,0.3); }
          50%       { border-color: rgba(239,68,68,1);   box-shadow: 0 0 0 6px rgba(239,68,68,0); }
        }
        .animate-pulse-border {
          animation: pulse-border 1.5s ease-in-out infinite;
        }
      `}</style>
    </div>
  );
}
