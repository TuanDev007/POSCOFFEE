import { formatVND } from '../../utils/currency';
import { useEffect, useId, useState } from 'react';
import { Armchair, ShoppingBag, X } from 'lucide-react';
import api from '../../api/client';
import './FloorPopup.css';
import toast from 'react-hot-toast';

function getTableDimensions(shape) {
  switch (shape) {
    case 'circle': return { w: 2, h: 2 };
    case 'rectangle_h': return { w: 3, h: 2 };
    case 'rectangle_v': return { w: 2, h: 3 };
    case 'square':
    default: return { w: 2, h: 2 };
  }
}

// Legacy floors can contain several tables at the same coordinates.
function canShowMap(tables) {
  const cells = new Set();
  for (const { x, y, shape, tableNumber, seats } of tables) {
    const { w, h } = getTableDimensions(shape);
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 ||
        x + w > 24 || y + h > 16 || tableNumber.length > 4 || seats > 99) return false;
    for (let row = y; row < y + h; row++) {
      for (let col = x; col < x + w; col++) {
        const cell = row * 24 + col;
        if (cells.has(cell)) return false;
        cells.add(cell);
      }
    }
  }
  return tables.length > 0;
}

function orderLabel(order) {
  return order.status === 'READY' ? 'Đã xong' : order.status === 'SENT_TO_KITCHEN' ? 'Đang chế biến' : 'Đơn nháp';
}

export default function FloorPopup({ onSelect, onNoTable, onClose, isInline = false }) {
  const [previewId, setPreviewId] = useState(null);
  const [floors, setFloors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedFloorId, setSelectedFloorId] = useState(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const floorsRes = await api.get('/floors');
        setFloors(floorsRes);
        if (floorsRes.length > 0) {
          setSelectedFloorId(floorsRes[0].id);
        }
      } catch {
        toast.error('Không tải được sơ đồ bàn');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const getTableOrder = (table) => {
    return table.orders?.[0] || null;
  };

  const getTableStatus = (table) => {
    if (!table.isActive) return 'inactive';
    const order = getTableOrder(table);
    return order ? 'occupied' : 'available';
  };

  /* Metrics across all floors */
  const totalTables = floors.reduce((n, f) => n + (f.tables?.filter(t => t.isActive).length || 0), 0);
  const occupied = floors.reduce((n, f) => n + (f.tables?.filter(t => t.isActive && getTableOrder(t))?.length || 0), 0);

  const activeFloor = floors.find(f => f.id === selectedFloorId);
  const activeFloorTables = activeFloor?.tables?.filter(t => t.isActive) || [];

  const tooltipId = useId();
  const showMap = canShowMap(activeFloorTables);
  const preview = activeFloorTables.find(table => table.id === previewId);
  const previewOrder = preview && getTableOrder(preview);

  const renderVisualFloorPlan = () => {
    if (loading) {
      return <div className="flex items-center justify-center h-64 text-slate-500 font-jakarta">Đang tải sơ đồ bàn…</div>;
    }

    if (floors.length === 0) {
      return (
        <div className="text-center py-12 text-slate-500 font-jakarta bg-white border-2 border-slate-200 rounded-2xl">
          <div className="flex justify-center mb-3">
            <Armchair size={48} className="text-slate-300" />
          </div>
          <p className="font-bold text-slate-700">Chưa có khu vực phục vụ.</p>
          <p className="text-xs mt-1">Vào Quản lý → Sơ đồ bàn để thiết lập khu vực.</p>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        {/* Floor Tab Selector */}
        <div className="flex gap-2 border-b-2 border-slate-100 pb-2 overflow-x-auto">
          {floors.map(f => (
            <button
              key={f.id}
              onClick={() => { setPreviewId(null); setSelectedFloorId(f.id); }}
              className={`px-4 py-2 rounded-xl text-xs md:text-sm font-bold border-2 transition shrink-0 font-outfit ${
                selectedFloorId === f.id
                  ? 'bg-[#804623] text-white border-slate-800 shadow-pop-xs hover:translate-y-[-1px]'
                  : 'bg-white text-slate-600 border-slate-100 hover:border-slate-200'
              }`}
            >
              {f.name} ({f.tables?.filter(t => t.isActive).length})
            </button>
          ))}
        </div>

        <div className="floor-container">
        <div className={`floor-grid ${showMap ? 'floor-map' : ''} border-2 border-slate-800 rounded-2xl bg-[var(--brand-bg)] bg-[radial-gradient(#cbd5e1_1.5px,transparent_1.5px)] [background-size:16px_16px] shadow-pop-xs`}>
          {activeFloorTables.map(table => {
            const status = getTableStatus(table);
            const order = getTableOrder(table);
            const { w, h } = getTableDimensions(table.shape);

            let bgClass = 'bg-white border-slate-200 hover:border-slate-800';
            if (status === 'available') {
              bgClass = 'bg-[#E6FDF4] border-slate-800 hover:bg-[#D1FAE5] hover:shadow-pop';
            } else if (status === 'occupied') {
              bgClass = 'bg-[#FDF4FF] border-violet-600 hover:bg-[var(--brand-tint)] hover:border-violet-800 hover:shadow-pop';
            }

            return (
              <button
                key={table.id}
                aria-label={`Bàn ${table.tableNumber}, ${table.seats} chỗ, ${order ? orderLabel(order) + ', ' + formatVND(order.total) : 'bàn trống'}`}
                onMouseEnter={() => setPreviewId(table.id)}
                onMouseLeave={() => setPreviewId(null)}
                onFocus={() => setPreviewId(table.id)}
                onBlur={() => setPreviewId(null)}
                aria-describedby={previewId === table.id && showMap ? tooltipId : undefined}
                onClick={() => status !== 'inactive' && onSelect(table, order)}
                disabled={status === 'inactive'}
                style={showMap ? {
                  '--column': `${table.x + 1} / span ${w}`,
                  '--row': `${table.y + 1} / span ${h}`,
                } : undefined}
                className={`floor-table ${table.shape === 'circle' ? 'floor-circle' : ''} rounded-xl border-2 font-jakarta focus-visible:outline-violet-700 ${bgClass}`}
              >
                <span className="font-bold text-slate-800">{table.tableNumber}</span>
                <span className="text-xs text-slate-600">{table.seats} chỗ</span>
                <span className={`floor-details text-xs font-semibold ${order ? 'text-violet-800' : 'text-emerald-800'}`}>
                  {order ? <>{orderLabel(order)}<br />{formatVND(order.total)}</> : 'Bàn trống'}
                </span>
              </button>
            );
          })}

          {showMap && preview && (
            <div id={tooltipId} role="tooltip"
              className="floor-preview pointer-events-none absolute z-10 w-44 max-w-[90%] rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700 shadow-lg"
              style={{
                left: `clamp(5.75rem, ${((preview.x + getTableDimensions(preview.shape).w / 2) / 24) * 100}%, calc(100% - 5.75rem))`,
                ...(preview.y >= 8
                  ? { bottom: `calc(${(1 - preview.y / 16) * 100}% + 6px)` }
                  : { top: `calc(${((preview.y + getTableDimensions(preview.shape).h) / 16) * 100}% + 6px)` }),
                transform: 'translateX(-50%)',
              }}>
              <strong className="block text-sm text-slate-900">Bàn {preview.tableNumber} · {preview.seats} chỗ</strong>
              {previewOrder ? (
                <>
                  <div className="mt-1 text-violet-700">{orderLabel(previewOrder)}</div>
                  <div className="mt-1 font-bold">{formatVND(previewOrder.total)}</div>
                </>
              ) : <div className="mt-1 text-emerald-700">Bàn trống</div>}
            </div>
          )}
          {activeFloorTables.length === 0 && (
            <div className="col-span-full flex flex-col items-center justify-center text-center p-4 bg-white/40 pointer-events-none">
              <span className="font-bold text-slate-400 text-xs md:text-sm font-jakarta">Khu vực này chưa có bàn</span>
            </div>
          )}
        </div>
        </div>
      </div>
    );
  };

  if (isInline) {
    return (
      <div className="h-full flex flex-col bg-white border-2 border-slate-800 rounded-2xl overflow-hidden animate-fadeIn" style={{ boxShadow: 'var(--pop-shadow-sm)' }}>
        {/* Header */}
        <div className="flex items-center justify-between px-3 sm:px-6 py-4 border-b-2 border-slate-100 shrink-0 bg-white">
          <div>
            <h2 className="text-xl font-bold text-slate-800 font-outfit">Chọn bàn theo khu vực</h2>
            <p className="text-xs text-slate-500 mt-0.5 font-jakarta">
              {occupied} bàn có khách · {totalTables - occupied} bàn trống · Tổng {totalTables} bàn
            </p>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-5 bg-[var(--brand-bg)]">
          {renderVisualFloorPlan()}
        </div>

        {/* Footer — No Table / Takeaway */}
        <div className="px-3 sm:px-6 py-4 border-t-2 border-slate-100 shrink-0 bg-white rounded-b-2xl">
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="flex-1">
              <p className="text-xs text-slate-500 font-jakarta">Dùng cho đơn tại quầy hoặc đơn mang đi.</p>
            </div>
            <button
              onClick={onNoTable}
              className="flex items-center gap-2 bg-violet-600 hover:bg-violet-700 border-2 border-slate-800 text-white px-5 py-2.5 rounded-xl text-sm font-bold transition shadow-pop-sm"
            >
              <ShoppingBag size={14} className="text-white" />
              <span className="font-outfit">Đơn không gắn bàn</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Chọn bàn"
      onKeyDown={event => { if (event.key === 'Escape') onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c120c]/60 backdrop-blur-sm p-4">
      <div 
        className="bg-white border-2 border-slate-800 rounded-2xl w-full min-w-0 max-w-[960px] max-h-[94dvh] flex flex-col"
        style={{ boxShadow: 'var(--pop-shadow-lg)', animation: 'modalIn 0.18s ease-out' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3 sm:px-6 py-4 border-b-2 border-slate-100 shrink-0">
          <div>
            <h2 className="text-xl font-bold text-slate-800 font-outfit">Chọn bàn</h2>
            <p className="text-xs text-slate-500 mt-0.5 font-jakarta">
              {occupied} bàn có khách · {totalTables - occupied} bàn trống · Tổng {totalTables} bàn
            </p>
          </div>
          <button autoFocus onClick={onClose} aria-label="Đóng sơ đồ bàn"
            className="shrink-0 w-10 h-10 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 bg-[var(--brand-bg)]">
          {renderVisualFloorPlan()}
        </div>

        {/* Footer — No Table / Takeaway */}
        <div className="px-3 sm:px-6 py-4 border-t-2 border-slate-100 shrink-0 bg-white rounded-b-2xl">
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="flex-1">
              <p className="text-xs text-slate-500 font-jakarta">Dùng cho đơn tại quầy hoặc đơn mang đi.</p>
            </div>
            <button
              onClick={onNoTable}
              className="flex items-center gap-2 bg-[#804623] hover:bg-[#703817] border-2 border-slate-800 text-white px-5 py-2.5 rounded-xl text-sm font-bold transition"
              style={{ boxShadow: 'var(--pop-shadow-sm)' }}
            >
              <ShoppingBag size={14} className="text-white" />
              <span className="font-outfit">Đơn không gắn bàn</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
