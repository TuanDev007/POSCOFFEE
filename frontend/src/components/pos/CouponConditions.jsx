import { Trash2 } from 'lucide-react';


const field = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-800';

export default function CouponConditions({ value, onChange, products }) {
  const combo = value.combo || [];
  const set = (name, next) => onChange({ ...value, [name]: next });
  const setRow = (index, item) => set('combo', combo.map((row, position) => position === index ? { ...row, ...item } : row));
  const selectableProducts = products.filter(product => product.isActive !== false);

  return (
    <fieldset className="min-w-0 space-y-3 rounded-xl border border-slate-200 p-3">
      <legend className="px-1 text-sm font-bold text-slate-700">Điều kiện áp dụng</legend>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={Boolean(value.studentOnly)} onChange={event => set('studentOnly', event.target.checked)} />
        Chỉ sinh viên có thẻ được xác nhận tại quầy
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={Boolean(value.firstOrderOnly)} onChange={event => set('firstOrderOnly', event.target.checked)} />
        Chỉ đơn đầu tiên của khách hàng có hồ sơ
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-semibold">Từ giờ (VN)
          <input className={field} type="time" required={Boolean(value.endTime)} value={value.startTime || ''} onChange={event => set('startTime', event.target.value)} />
        </label>
        <label className="text-xs font-semibold">Đến giờ (VN)
          <input className={field} type="time" required={Boolean(value.startTime)} value={value.endTime || ''} onChange={event => set('endTime', event.target.value)} />
        </label>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="text-xs font-semibold">Số món tối thiểu
          <input className={field} type="number" min="1" step="1" value={value.minQuantity ?? ''} onChange={event => set('minQuantity', event.target.value)} />
        </label>
        <label className="text-xs font-semibold">Tạm tính tối thiểu (đ)
          <input className={field} type="number" min="0" step="1" value={value.minSubtotal ?? ''} onChange={event => set('minSubtotal', event.target.value)} />
        </label>
        <label className="text-xs font-semibold">Trần tổng giảm (%)
          <input className={field} type="number" min="0.01" max="100" step="0.01" value={value.maxDiscountPercent ?? ''} onChange={event => set('maxDiscountPercent', event.target.value)} />
          <span className="mt-1 block font-normal text-slate-600">Gồm mã giảm giá và khuyến mãi tự động.</span>
        </label>
      </div>
      <div className="space-y-2">
        {combo.map(({productId,quantity}, index) => (
          <div key={index} className="grid grid-cols-[minmax(0,1fr)_4rem_auto] items-center gap-2">
            <select aria-label={`Món combo ${index + 1}`} className={field} required value={productId} onChange={event => setRow(index, { productId: event.target.value })}>
              <option value="">Chọn món</option>
              {productId && !selectableProducts.some(product => product.id === productId) && <option value={productId}>Món đã ngừng bán</option>}
              {selectableProducts.map(product => <option key={product.id} value={product.id} disabled={product.id !== productId && combo.some(row => row.productId === product.id)}>{product.name}</option>)}
            </select>
            <input aria-label={`Số lượng món combo ${index + 1}`} className={field} type="number" required min="1" step="1" value={quantity} onChange={event => setRow(index, { quantity: event.target.value })} />
            <button aria-label={`Bỏ món combo ${index + 1}`} type="button" className="rounded-lg p-2 text-red-600 hover:bg-red-50" onClick={() => set('combo', combo.filter((_, position) => position !== index))}><Trash2 size={16} /></button>
          </div>
        ))}
        <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold hover:bg-slate-50"
          disabled={combo.length >= 10 || combo.length >= selectableProducts.length}
          onClick={() => set('combo', [...combo, { productId: '', quantity: 1 }])}>Thêm món vào điều kiện combo</button>
      </div>
    </fieldset>
  );
}
