import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Check, Clock3, Coffee, RefreshCw, Utensils } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import { formatVND } from '../../utils/currency';

const socketUrl = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, '');

function useTicketTimer(createdAt, claimedAt) {
  const [now, setNow] = useState(Date.now());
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
  const [tickets, setTickets] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try { setTickets(await api.get('/kds/service-queue')); }
    catch { toast.error('Không tải được món chờ phục vụ'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);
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

  return <main className="min-h-screen bg-[var(--brand-bg)] text-slate-800">
    <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b-2 border-slate-800 bg-white px-4 py-3 shadow-[0_2px_0_var(--brand-shadow)]">
      <div className="flex items-center gap-3"><Utensils className="text-emerald-700"/><div><h1 className="text-xl font-black">Món chờ phục vụ</h1><p className="text-xs text-slate-500">Xin nhận món, mang ra bàn và xác nhận đã giao</p></div></div>
      <div className="flex items-center gap-2"><button onClick={load} className="rounded-xl border-2 border-slate-800 bg-white p-2" title="Làm mới"><RefreshCw size={18}/></button><span className="hidden text-sm font-semibold text-slate-600 sm:inline">{user?.name}</span><button onClick={() => { useAuthStore.getState().logout(); navigate('/login'); }} className="rounded-xl bg-slate-800 px-3 py-2 text-sm font-bold text-white">Đăng xuất</button></div>
    </header>
    <section className="mx-auto max-w-6xl p-4 sm:p-6">
      <div className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-600"><Coffee size={17}/>{tickets.length} đơn đang chờ giao</div>
      {loading ? <p className="py-16 text-center text-slate-500">Đang tải…</p> : tickets.length === 0 ? <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-12 text-center"><Check className="mx-auto mb-3 text-emerald-600" size={36}/><p className="font-bold">Chưa có món nào cần mang ra</p></div> :
        <div className="grid gap-4 md:grid-cols-2">{tickets.map(ticket => <ServiceTicket key={ticket.id} ticket={ticket} busy={busyId === ticket.id} onUpdate={updateDelivery} />)}</div>}
    </section>
  </main>;
}
