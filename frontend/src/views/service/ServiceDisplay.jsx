import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import {
  Armchair, Check, ChefHat, Clock3, Coffee, ClipboardList, LogOut,
  RefreshCw, Sparkles, ShoppingBag, Utensils, UtensilsCrossed,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import { formatVND } from '../../utils/currency';
import VoiceOrder from '../../components/pos/VoiceOrder';
import { orderChatKey } from '../../components/pos/orderChat';
import OrderView from '../pos/OrderView';
import OrdersList from '../pos/OrdersList';
import FloorPopup from '../pos/FloorPopup';

const socketUrl = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, '');

function useTicketTimer(createdAt, claimedAt) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (claimedAt) return undefined;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [claimedAt]);
  const end = claimedAt ? new Date(claimedAt).getTime() : now;
  const elapsed = Math.max(0, Math.floor((end - new Date(createdAt).getTime()) / 1000));
  const hours = Math.floor(elapsed / 3600);
  const minutes = Math.floor((elapsed % 3600) / 60);
  const seconds = elapsed % 60;
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function ServiceTicket({ ticket, busy, onUpdate }) {
  const order = ticket.order;
  const elapsed = useTicketTimer(ticket.createdAt, ticket.claimedAt);
  return <article className="overflow-hidden rounded-2xl border-2 border-slate-800 bg-white shadow-[4px_4px_0_var(--brand-shadow)]">
    <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-emerald-50 p-4"><div><h2 className="text-lg font-black">#{order.orderNumber}</h2><p className="font-bold text-emerald-800">{order.table ? `Bàn ${order.table.tableNumber}` : 'Mang đi'}</p><p className="mt-1 text-xs font-bold text-slate-600">{ticket.claimedAt ? 'Đang mang món ra' : 'Món đã xong · Chờ phục vụ nhận'}</p></div><span className="flex items-center gap-1 rounded-full bg-white px-3 py-1 text-sm font-black tabular-nums text-emerald-800"><Clock3 size={15}/>{elapsed}</span></div>
    <div className="space-y-2 p-4">{order.lines.filter(line => !line.product || line.product.showOnKds).map(line => <div key={line.id} className="flex justify-between gap-3 text-sm"><span><b>{line.quantity}×</b> {line.product?.name}{line.note ? <span className="block text-xs text-slate-500">{line.note}</span> : null}</span><span className="shrink-0 font-semibold">{formatVND(line.lineTotal)}</span></div>)}</div>
    <div className="flex items-center justify-between gap-3 border-t border-slate-200 p-4"><span className="font-bold">Tổng {formatVND(order.total)}</span><button disabled={busy} onClick={() => onUpdate(ticket)} className="flex items-center gap-2 rounded-xl border-2 border-slate-800 bg-emerald-600 px-4 py-2.5 font-black text-white disabled:opacity-60"><Check size={17}/>{busy ? 'Đang cập nhật…' : ticket.claimedAt ? 'Đã giao cho khách' : 'Xác nhận đã nhận món'}</button></div>
  </article>;
}

export default function ServiceDisplay() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [view, setView] = useState('queue');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [tickets, setTickets] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(null);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [selectedTable, setSelectedTable] = useState(null);
  const [currentOrder, setCurrentOrder] = useState(null);
  const [orderMode, setOrderMode] = useState(false);
  const [showFloorPopup, setShowFloorPopup] = useState(false);

  const load = useCallback(() => api.get('/kds/service-queue')
    .then(setTickets)
    .catch(() => toast.error('Không tải được món chờ phục vụ'))
    .finally(() => setLoading(false)), []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api.get('/session/current').then(setSession).catch(() => {});
  }, []);

  useEffect(() => {
    const socket = io(socketUrl, { withCredentials: true });
    socket.emit('join-kds', user?.organizationId);
    socket.on('ticket-updated', load);
    socket.on('ticket-claimed', ({ ticketId, claimedAt }) => setTickets(prev => prev.map(ticket => ticket.id === ticketId ? { ...ticket, claimedAt } : ticket)));
    socket.on('ticket-served', ({ ticketId }) => setTickets(prev => prev.filter(ticket => ticket.id !== ticketId)));
    socket.on('order-cancelled', load);
    socket.on('order-paid', load);
    return () => socket.disconnect();
  }, [load, user?.organizationId]);

  const updateDelivery = async (ticket) => {
    setBusyId(ticket.id);
    try {
      if (!ticket.claimedAt) {
        const claimed = await api.put(`/kds/tickets/${ticket.id}/claim`);
        setTickets(prev => prev.map(item => item.id === ticket.id ? { ...item, ...claimed } : item));
        toast.success(`Đã nhận món đơn ${ticket.order.orderNumber}`);
      } else {
        await api.put(`/kds/tickets/${ticket.id}/served`);
        setTickets(prev => prev.filter(item => item.id !== ticket.id));
        toast.success(`Đã giao đơn ${ticket.order.orderNumber}`);
      }
    } catch (error) { toast.error(error.error || 'Không thể xác nhận đã giao món'); }
    finally { setBusyId(null); }
  };

  const ensureSession = async () => {
    setSessionLoading(true);
    try {
      let activeSession = session || await api.get('/session/current');
      if (!activeSession) activeSession = await api.post('/session/open');
      setSession(activeSession);
      return activeSession;
    } catch (error) {
      toast.error(error.error || 'Không mở được ca bán hàng');
      return null;
    } finally { setSessionLoading(false); }
  };

  const startNewOrder = async () => {
    setView('create');
    setSelectedTable(null);
    setCurrentOrder(null);
    setOrderMode(false);
    await ensureSession();
  };

  const selectTable = (table, order = null) => {
    setSelectedTable(table);
    setCurrentOrder(order ? { ...order, table } : null);
    setOrderMode(true);
    setShowFloorPopup(false);
  };

  const chooseTakeaway = () => {
    setSelectedTable(null);
    setOrderMode(true);
    setShowFloorPopup(false);
  };

  const handleOrderComplete = () => {
    setSelectedTable(null);
    setCurrentOrder(null);
    setOrderMode(false);
  };

  const openSavedOrder = (order) => {
    setSelectedTable(order.table || null);
    setCurrentOrder(order);
    setOrderMode(true);
    setView('create');
  };

  const handleLogout = async () => {
    try { await api.post('/auth/logout'); } catch { /* Clear the local session even if the server is unavailable. */ }
    useAuthStore.getState().logout();
    navigate('/login');
    toast.success('Đã đăng xuất');
  };

  const isOrderOpen = orderMode || Boolean(selectedTable || currentOrder);

  const showQueueAssistant = view !== 'create' || !isOrderOpen;
  const chatKey = orderChatKey(user, 'service-queue');

  return <main className="flex h-dvh min-h-0 flex-col overflow-hidden bg-[var(--brand-bg)] text-slate-800">
    <header className="sticky top-0 z-10 flex flex-wrap shrink-0 items-center justify-between gap-3 border-b-2 border-slate-800 bg-white px-4 py-3 shadow-[0_2px_0_var(--brand-shadow)]">
      <div className="flex items-center gap-3"><Utensils className="text-emerald-700"/><div><h1 className="text-sm sm:text-xl font-black">Cafe POS · Phục vụ</h1><p className="hidden sm:block text-xs text-slate-500">Tạo đơn, thu tiền và mang món ra bàn</p></div></div>
      <nav className="order-last flex w-full items-center gap-1 overflow-x-auto lg:order-none lg:w-auto">
        <button onClick={() => setView('queue')} className={`flex min-h-10 shrink-0 items-center gap-2 rounded-xl border-2 px-3 text-sm font-bold ${view === 'queue' ? 'border-slate-800 bg-emerald-600 text-white' : 'border-transparent text-slate-600 hover:bg-emerald-50'}`}><UtensilsCrossed size={16}/>Chờ giao ({tickets.length})</button>
        <button onClick={startNewOrder} disabled={sessionLoading} className={`flex min-h-10 shrink-0 items-center gap-2 rounded-xl border-2 px-3 text-sm font-bold ${view === 'create' ? 'border-slate-800 bg-[#804623] text-white' : 'border-transparent text-slate-600 hover:bg-amber-50'}`}><ShoppingBag size={16}/>Tạo đơn</button>
        <button onClick={() => setView('orders')} className={`flex min-h-10 shrink-0 items-center gap-2 rounded-xl border-2 px-3 text-sm font-bold ${view === 'orders' ? 'border-slate-800 bg-slate-800 text-white' : 'border-transparent text-slate-600 hover:bg-slate-100'}`}><ClipboardList size={16}/>Đơn hàng</button>
      </nav>
      <div className="flex shrink-0 items-center gap-2">
        {showQueueAssistant && <button type="button" aria-label="Trợ lý phục vụ" aria-haspopup="dialog"
          onClick={() => setAssistantOpen(true)}
          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl bg-brand-accent px-3 text-sm font-bold text-white">
          <Sparkles size={17}/><span className="hidden sm:inline">Trợ lý phục vụ</span>
        </button>}
        <span className="hidden text-sm font-semibold text-slate-600 xl:inline">{user?.name}</span><button onClick={handleLogout} className="flex min-h-10 items-center gap-2 rounded-xl bg-brand-muted px-3 py-2 text-sm font-bold text-brand-fg" aria-label="Đăng xuất"><LogOut size={16}/><span className="hidden sm:inline">Đăng xuất</span></button></div>
    </header>

    <section className={`min-h-0 flex-1 overflow-y-auto ${view === 'queue' ? 'block' : 'hidden'}`}>
      <div className="mx-auto max-w-6xl p-4 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3"><div className="flex items-center gap-2 text-sm font-bold text-slate-600"><Coffee size={17}/>{tickets.length} đơn đang chờ giao</div><button onClick={load} className="rounded-xl border-2 border-slate-800 bg-white p-2" title="Làm mới"><RefreshCw size={18}/></button></div>
        {loading ? <p className="py-16 text-center text-slate-500">Đang tải…</p> : tickets.length === 0 ? <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-12 text-center"><Check className="mx-auto mb-3 text-emerald-600" size={36}/><p className="font-bold">Chưa có món nào cần mang ra</p><p className="mt-1 text-sm text-slate-500">Đơn mới tạo sẽ xuất hiện ở đây sau khi pha chế hoàn tất.</p></div> :
          <div className="grid items-start gap-4 md:grid-cols-2">{tickets.map(ticket => <ServiceTicket key={ticket.id} ticket={ticket} busy={busyId === ticket.id} onUpdate={updateDelivery} />)}</div>}
      </div>
    </section>

    <section className={`min-h-0 flex-1 overflow-hidden ${view === 'create' ? 'flex flex-col' : 'hidden'}`}>
      {isOrderOpen && <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 py-2">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-700">{selectedTable ? <><Armchair size={16}/>Bàn {selectedTable.tableNumber}</> : <><ShoppingBag size={16}/>Đơn mang đi</>}{currentOrder && <span className="text-xs font-semibold text-slate-500">· #{currentOrder.orderNumber}</span>}</div>
        <button onClick={() => setShowFloorPopup(true)} className="rounded-lg border-2 border-slate-800 bg-white px-3 py-1.5 text-xs font-bold">Đổi bàn / Mang đi</button>
      </div>}
      {isOrderOpen ? <div className="min-h-0 flex-1"><OrderView table={selectedTable} session={session} existingOrder={currentOrder} initialOrder={currentOrder} onOrderComplete={handleOrderComplete} onOrderUpdate={setCurrentOrder} assistantEnabled={view === 'create'}/></div> : <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto p-4 sm:p-8">
        <div className="w-full max-w-3xl rounded-2xl border-2 border-slate-800 bg-white p-6 shadow-[4px_4px_0_var(--brand-shadow)] sm:p-8">
          <div className="mb-6 flex items-center gap-3"><div className="flex size-11 items-center justify-center rounded-xl border-2 border-slate-800 bg-amber-100"><ShoppingBag className="text-amber-700"/></div><div><h2 className="text-xl font-black">Tạo đơn cho khách</h2><p className="text-sm text-slate-500">Chọn bàn hoặc tạo đơn mang đi, thêm món rồi thanh toán ngay trên máy phục vụ.</p></div></div>
          {!session && !sessionLoading && <div className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800"><span>Chưa có ca bán hàng mở.</span><button onClick={ensureSession} className="shrink-0 rounded-lg border-2 border-amber-800 bg-white px-3 py-1.5 text-xs font-black">Mở ca</button></div>}
          <div className="grid gap-4 sm:grid-cols-2">
            <button onClick={() => setShowFloorPopup(true)} disabled={sessionLoading || !session} className="rounded-2xl border-2 border-slate-800 bg-violet-600 p-5 text-left font-bold text-white shadow-[3px_3px_0_var(--brand-shadow)] disabled:opacity-60"><Armchair className="mb-3"/><span className="block text-lg">Đặt tại bàn</span><span className="mt-1 block text-sm font-medium text-violet-100">Chọn bàn rồi ghi món khách gọi.</span></button>
            <button onClick={chooseTakeaway} disabled={sessionLoading || !session} className="rounded-2xl border-2 border-slate-800 bg-emerald-500 p-5 text-left font-bold text-slate-900 shadow-[3px_3px_0_var(--brand-shadow)] disabled:opacity-60"><ShoppingBag className="mb-3"/><span className="block text-lg">Mang đi / tại quầy</span><span className="mt-1 block text-sm font-medium text-emerald-950">Tạo đơn không cần chọn bàn.</span></button>
          </div>
        </div>
      </div>}
    </section>

    <section className={`min-h-0 flex-1 overflow-hidden ${view === 'orders' ? 'block' : 'hidden'}`}>
      {session ? <OrdersList session={session} onEditOrder={openSavedOrder} allowCancel={false}/> : <div className="p-8 text-center text-slate-500">Mở ca để xem các đơn hàng.</div>}
    </section>

    {assistantOpen && showQueueAssistant && <VoiceOrder
      key={chatKey} chatKey={chatKey} shift={session?.id} serviceQueue
      cart={[]} products={[]} table="Chờ giao" onClose={() => setAssistantOpen(false)}
    />}
    {showFloorPopup && <FloorPopup onSelect={selectTable} onNoTable={chooseTakeaway} onClose={() => setShowFloorPopup(false)}/>}
    {sessionLoading && <div className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-xl border-2 border-slate-800 bg-white px-4 py-2 text-sm font-bold shadow-[3px_3px_0_var(--brand-shadow)]"><ChefHat size={16} className="text-emerald-700"/>Đang mở ca…</div>}
  </main>;
}
