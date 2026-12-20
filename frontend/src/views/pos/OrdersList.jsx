import { formatVND } from '../../utils/currency';
import { paymentLabel } from '../../components/pos/labels';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api/client';
import toast from 'react-hot-toast';
import { TableSkeleton } from '../../components/ui/SkeletonLoader';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import {
  Armchair, ShoppingBag, ClipboardList, Ticket,
  CheckCircle2, Edit3, Trash2, RefreshCw, ChevronDown,
  Coins, ShoppingCart, ChefHat, XCircle, BellRing
} from 'lucide-react';

const BG     = 'var(--brand-bg)';
const WHITE  = '#FFFFFF';
const FG     = 'var(--brand-fg)';
const MUTED  = 'var(--brand-muted-fg)';
const BORDER = 'var(--brand-border)';
const ACCENT = '#804623';
const EMERALD= '#34D399';
const FONT_H = "'Be Vietnam Pro', system-ui, sans-serif";
const FONT_B = "'Be Vietnam Pro', system-ui, sans-serif";

const STATUS_CONFIG = {
  PAID:             { color: '#059669', bg: `${EMERALD}20`, border: `${EMERALD}60`, label: 'Đã thanh toán',      accent: EMERALD },
  READY:            { color: 'var(--brand-link)', bg: 'var(--brand-tint)',      border: '#C4B5FD',      label: 'Đã xong',  accent: '#804623' },
  SENT_TO_KITCHEN:  { color: '#2563EB', bg: '#EFF6FF',      border: '#BFDBFE',      label: 'Đang chế biến',   accent: '#60A5FA' },
  DRAFT:            { color: MUTED,     bg: 'var(--brand-bg)',      border: BORDER,         label: 'Đơn nháp',     accent: MUTED },
  CANCELLED:        { color: '#DC2626', bg: '#FEF2F2',      border: '#FECACA',      label: 'Đã hủy', accent: '#F87171' },
};

export default function OrdersList({ session, onEditOrder, allowCancel = true }) {
  const navigate = useNavigate();
  const sessionId = session?.id;
  const [refreshCount, setRefreshCount] = useState(0);
  const [result, setResult] = useState(null);
  const orders = result?.sessionId === sessionId ? result?.orders ?? [] : [];
  const loading = result?.sessionId !== sessionId || result?.refreshCount !== refreshCount;
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [expanded, setExpanded] = useState(null);

  const fetchOrders = () => setRefreshCount(count => count + 1);

  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    api.get(`/orders?sessionId=${sessionId}`).then(data => {
      if (active) setResult({ sessionId, refreshCount, orders: data || [] });
    }).catch(() => {
      if (!active) return;
      toast.error('Không tải được danh sách đơn hàng');
      setResult(previous => ({
        sessionId,
        refreshCount,
        orders: previous?.sessionId === sessionId ? previous.orders : [],
      }));
    });
    return () => { active = false; };
  }, [sessionId, refreshCount]);

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setCancelLoading(true);
    try {
      await api.put(`/orders/${cancelTarget}/cancel`);
      toast.success('Đã hủy đơn hàng');
      fetchOrders();
    } catch {
      toast.error('Không hủy được đơn hàng');
    } finally {
      setCancelLoading(false);
      setCancelTarget(null);
    }
  };

  const handleEditOrder = (order) => {
    const cartItems = order.lines.map(line => ({
      productId: line.productId,
      name: line.product.name,
      unitPrice: parseFloat(line.unitPrice),
      price: parseFloat(line.unitPrice),
      quantity: line.quantity,
      lineTotal: parseFloat(line.lineTotal),
      categoryColor: line.product.category?.color || ACCENT,
      color: line.product.category?.color || ACCENT,
      tax: parseFloat(line.product.tax || 0),
    }));
    const loadOrder = {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      tableId: order.tableId,
      table: order.table,
      customerIds: order.customers?.map(c => c.id) || (order.customerId ? [order.customerId] : []),
      customers: order.customers || (order.customer ? [order.customer] : []),
      couponCode: order.couponCode,
      cartItems,
    };
    if (onEditOrder) {
      onEditOrder(loadOrder);
      return;
    }
    navigate('/pos', {
      state: { loadOrder }
    });
  };

  const statusOrder = { READY: 0, SENT_TO_KITCHEN: 1, DRAFT: 2, PAID: 3, CANCELLED: 4 };
  const sorted = [...orders].sort((a, b) =>
    (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9) ||
    new Date(b.createdAt) - new Date(a.createdAt)
  );

  const revenue = orders.filter(o => o.status === 'PAID').reduce((s, o) => s + parseFloat(o.total || 0), 0);

  return (
    <div className="h-full flex flex-col overflow-hidden" style={{ background: BG, fontFamily: FONT_B }}>

      {/* ── Header ── */}
      <div className="px-5 py-4 shrink-0 flex items-center justify-between"
           style={{ borderBottom: `2px solid ${BORDER}`, background: WHITE }}>
        <div>
          <h2 className="font-black text-xl" style={{ color: FG, fontFamily: FONT_H }}>Đơn hàng</h2>
          <p className="text-xs mt-0.5 font-semibold" style={{ color: MUTED }}>
            {session
              ? `Đã mở ca lúc ${new Date(session.openedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
              : 'Chưa mở ca'}
          </p>
        </div>
        <button
          onClick={fetchOrders}
          className="flex items-center gap-1.5 text-sm font-bold px-4 py-2 rounded-xl transition-all duration-200 border-2"
          style={{ background: WHITE, color: MUTED, borderColor: BORDER, boxShadow: `2px 2px 0px 0px ${BORDER}` }}
          onMouseEnter={e => { e.currentTarget.style.background = 'var(--brand-muted)'; e.currentTarget.style.color = FG; }}
          onMouseLeave={e => { e.currentTarget.style.background = WHITE; e.currentTarget.style.color = MUTED; }}
        >
          <RefreshCw size={14} strokeWidth={2.5} className={loading ? 'animate-spin' : ''} />
          Làm mới
        </button>
      </div>

      {/* ── Stats row ── */}
      {!loading && orders.length > 0 && (
        <div className="px-5 py-3 shrink-0 flex items-center gap-2 flex-wrap"
             style={{ borderBottom: `2px solid ${BORDER}`, background: WHITE }}>
          {[
            { label: 'Đã xong',    status: 'READY',           icon: BellRing },
            { label: 'Đang chế biến',  status: 'SENT_TO_KITCHEN', icon: ChefHat },
            { label: 'Đơn nháp',    status: 'DRAFT',           icon: ShoppingCart },
            { label: 'Đã thanh toán',     status: 'PAID',            icon: CheckCircle2 },
            { label: 'Đã hủy',status: 'CANCELLED',       icon: XCircle },
          ].map(({ label, status, icon: Icon }) => {
            const count = orders.filter(o => o.status === status).length;
            const cfg = STATUS_CONFIG[status];
            if (!count) return null;
            return (
              <div key={status}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border-2"
                style={{ background: cfg.bg, borderColor: cfg.border, color: cfg.color }}>
                <Icon size={12} strokeWidth={2.5} />
                {label}: {count}
              </div>
            );
          })}
          <div className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black border-2"
               style={{ background: `${ACCENT}12`, borderColor: `${ACCENT}50`, color: 'var(--brand-link)' }}>
            <Coins size={12} strokeWidth={2.5} />
            Doanh thu: {formatVND(revenue)}
          </div>
        </div>
      )}

      {/* ── Orders list ── */}
      <div className="flex-1 overflow-y-auto px-5 py-4" style={{ background: BG }}>
        {loading ? (
          <TableSkeleton rows={6} />
        ) : sorted.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full min-h-[200px] gap-4 text-center">
            <div className="w-20 h-20 rounded-2xl flex items-center justify-center border-2"
                 style={{ background: WHITE, borderColor: BORDER, boxShadow: `4px 4px 0px 0px ${BORDER}` }}>
              <ClipboardList size={36} style={{ color: BORDER }} />
            </div>
            <div>
              <div className="font-bold text-base" style={{ color: MUTED, fontFamily: FONT_H }}>Ca này chưa có đơn hàng</div>
              <div className="text-sm mt-1" style={{ color: 'var(--brand-line)' }}>Chọn Tạo đơn để bắt đầu bán hàng.</div>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {sorted.map(order => {
              const cfg = STATUS_CONFIG[order.status] || STATUS_CONFIG.DRAFT;
              const isExpanded = expanded === order.id;
              return (
                <div key={order.id}
                  className="rounded-xl overflow-hidden transition-all duration-200"
                  style={{ background: WHITE, border: `2px solid ${BORDER}`, boxShadow: `4px 4px 0px 0px ${BORDER}` }}>

                  {/* Main row */}
                  <div
                    className="flex items-center gap-3 px-4 py-3 cursor-pointer"
                    style={{ borderLeft: `4px solid ${cfg.accent}` }}
                    onClick={() => setExpanded(isExpanded ? null : order.id)}
                  >
                    {/* Order # */}
                    <div className="font-black tabular-nums text-sm shrink-0" style={{ color: ACCENT, minWidth: 100 }}>
                      {order.orderNumber}
                    </div>

                    {/* Table / Takeaway */}
                    <div className="text-xs flex items-center gap-1 shrink-0 font-semibold" style={{ color: MUTED, minWidth: 80 }}>
                      {order.table ? (
                        <><Armchair size={12} strokeWidth={2.5} /> {order.table.tableNumber.toUpperCase()}</>
                      ) : (
                        <><ShoppingBag size={12} strokeWidth={2.5} /> Mang đi</>
                      )}
                    </div>

                    {/* Items + customer */}
                    <div className="flex-1 text-xs font-semibold" style={{ color: MUTED }}>
                      {order.lines?.length || 0} món
                      {((order.customers && order.customers.length > 0) || order.customer) && (
                        <span className="ml-2 hidden sm:inline" style={{ color: ACCENT }}>
                          · {order.customers?.map(c => c.name).join(', ') || order.customer?.name}
                        </span>
                      )}
                    </div>

                    {/* Total */}
                    <div className="font-black text-sm shrink-0" style={{ color: ACCENT }}>
                      {formatVND(order.total)}
                    </div>

                    {/* Status badge */}
                    <div className="shrink-0">
                      <span className="px-2.5 py-1 rounded-lg text-xs font-bold border-2"
                        style={{ background: cfg.bg, borderColor: cfg.border, color: cfg.color }}>
                        {cfg.label}
                      </span>
                    </div>

                    {/* Time */}
                    <div className="text-xs shrink-0 font-semibold hidden sm:block" style={{ color: MUTED }}>
                      {new Date(order.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                    </div>

                    {/* Expand arrow */}
                    <ChevronDown
                      size={14} strokeWidth={2.5}
                      className="transition-transform duration-200 shrink-0"
                      style={{ color: MUTED, transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
                    />
                  </div>

                  {/* Expanded detail */}
                  {isExpanded && (
                    <div className="px-4 py-3" style={{ borderTop: `2px solid ${BORDER}`, background: '#FAFAFA' }}>
                      {/* Line items */}
                      <div className="space-y-1.5 mb-3">
                        {order.lines?.map(l => {
                          const rate = parseFloat(l.product?.tax || 0);
                          const lineTax = parseFloat(l.lineTotal || 0) * (rate / 100);
                          return (
                            <div key={l.id} className="flex items-center justify-between text-sm">
                              <div className="flex items-center gap-2">
                                <div className="w-2 h-2 rounded-full shrink-0"
                                     style={{ background: l.product?.category?.color || ACCENT }} />
                                <div className="flex flex-col">
                                  <span className="font-semibold" style={{ color: FG }}>{l.product?.name} <span className="text-xs font-normal" style={{ color: MUTED }}>× {l.quantity}</span></span>
                                  {rate > 0 && (
                                    <span className="text-[10px] text-emerald-600 font-medium leading-none mt-0.5">
                                      Thuế {rate}%: {formatVND(lineTax)}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span className="font-bold" style={{ color: ACCENT }}>{formatVND(l.lineTotal)}</span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Totals */}
                      <div className="space-y-1 text-xs pt-2" style={{ borderTop: `2px solid ${BORDER}` }}>
                        <div className="flex justify-between font-semibold" style={{ color: MUTED }}>
                          <span>Tạm tính</span><span style={{ color: FG }}>{formatVND(order.subtotal)}</span>
                        </div>
                        {parseFloat(order.discountAmount) > 0 && (
                          <div className="flex justify-between font-bold" style={{ color: '#059669' }}>
                            <span>Giảm giá</span><span>−{formatVND(order.discountAmount)}</span>
                          </div>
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
                              <div key={rate} className="flex justify-between font-semibold" style={{ color: MUTED }}>
                                <span>Thuế ({rate}%)</span>
                                <span style={{ color: FG }}>{formatVND(amt)}</span>
                              </div>
                            );
                          });
                        })()}
                        <div className="flex justify-between font-black text-sm pt-1 border-t-2" style={{ color: ACCENT, borderColor: BORDER }}>
                          <span>Tổng cộng</span><span>{formatVND(order.total)}</span>
                        </div>
                      </div>

                      {/* Payment info */}
                      {order.status === 'PAID' && (
                        <div className="mt-3 flex items-center gap-2 text-xs px-3 py-2 rounded-xl border-2 font-semibold"
                             style={{ background: `${EMERALD}15`, borderColor: `${EMERALD}60`, color: '#059669' }}>
                          <CheckCircle2 size={13} strokeWidth={2.5} />
                          <span>Thanh toán bằng {paymentLabel(order.paymentMethod)}</span>
                          {order.couponCode && (
                            <span className="ml-2 flex items-center gap-1" style={{ color: ACCENT }}>
                              <Ticket size={11} strokeWidth={2.5} /> {order.couponCode}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Actions */}
                      {order.status === 'READY' && (
                        <div className="flex gap-2 mt-3">
                          <div
                            className="flex-1 py-2.5 rounded-xl text-sm font-black flex items-center justify-center gap-1.5 border-2"
                            style={{ background: 'var(--brand-tint)', borderColor: '#C4B5FD', color: 'var(--brand-link)' }}
                          >
                            <BellRing size={13} strokeWidth={2.5} /> Pha chế đã hoàn tất. Có thể thu tiền.
                          </div>
                          <button
                            onClick={() => handleEditOrder(order)}
                            className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-black transition-all duration-200 border-2"
                            style={{ background: ACCENT, color: '#fff', borderColor: FG, boxShadow: `3px 3px 0px 0px ${FG}` }}
                          >
                            <CheckCircle2 size={13} strokeWidth={2.5} /> Thu tiền
                          </button>
                        </div>
                      )}
                      {(order.status === 'DRAFT' || order.status === 'SENT_TO_KITCHEN') && (
                        <div className="flex gap-2 mt-3">
                          <button
                            onClick={() => handleEditOrder(order)}
                            className="flex-1 py-2.5 rounded-xl text-sm font-black transition-all duration-200 flex items-center justify-center gap-1.5 border-2"
                            style={{ background: ACCENT, color: '#fff', borderColor: FG, boxShadow: `3px 3px 0px 0px ${FG}` }}
                          >
                            <Edit3 size={13} strokeWidth={2.5} /> Sửa đơn
                          </button>
                          {allowCancel && (
                            <button
                              onClick={() => setCancelTarget(order.id)}
                              className="flex-1 py-2.5 rounded-xl text-sm font-black transition-all duration-200 flex items-center justify-center gap-1.5 border-2"
                              style={{ background: '#FEF2F2', borderColor: '#FECACA', color: '#DC2626', boxShadow: `3px 3px 0px 0px #FECACA` }}
                            >
                              <Trash2 size={13} strokeWidth={2.5} /> Hủy đơn
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={!!cancelTarget}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancel}
        loading={cancelLoading}
        title="Hủy đơn hàng?"
        message="Đơn sẽ chuyển sang trạng thái đã hủy. Thao tác này không thể hoàn tác."
        confirmLabel="Hủy đơn"
        confirmClass="bg-red-500 hover:bg-red-600"
      />
    </div>
  );
}
