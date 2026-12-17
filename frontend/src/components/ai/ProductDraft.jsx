import { useId, useState } from 'react';
import { formatVND } from '../../utils/currency';

const field = 'min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900';
const units = ['cái', 'tách', 'ly', 'đĩa', 'tô', 'chai', 'lát', 'miếng', 'viên', 'phần', 'suất nhỏ', 'kg', 'g', 'ml', 'l'];

export default function ProductDraft({ draft, disabled, saving, error, onConfirm, onCancel }) {
  const title = useId();
  const [form, setForm] = useState({
    name: draft.name ?? '',
    price: draft.price ?? '',
    categoryId: draft.categoryId ?? '',
    unitOfMeasure: draft.unitOfMeasure || 'cái',
    tax: draft.tax ?? 5,
    showOnKds: draft.showOnKds ?? true,
  });

  function change(event) {
    const { name, type, value, checked } = event.currentTarget;
    setForm(previous => ({ ...previous, [name]: type === 'checkbox' ? checked : value }));
  }

  function submit(event) {
    event.preventDefault();
    if (disabled) return;
    void onConfirm({
      ...form, name: form.name.trim(), price: Number(form.price), tax: Number(form.tax), confirmed: true,
    });
  }

  return (
    <form className="mt-3 space-y-2 rounded-xl border border-violet-200 bg-violet-50 p-3 text-slate-900"
      aria-labelledby={title} onSubmit={submit}>
      <h3 id={title} className="font-extrabold">Xem trước món mới</h3>
      <fieldset disabled={disabled} className="min-w-0 space-y-2">
        <label className="block text-xs font-bold">
          Tên món
          <input className={field} name="name" value={form.name} onChange={change} required minLength={2} maxLength={120} pattern=".*\S.*" />
        </label>
        <label className="block text-xs font-bold">
          Danh mục
          <select className={field} name="categoryId" value={form.categoryId} onChange={change} required>
            <option value="">Chọn danh mục</option>
            {draft.categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs font-bold">
            Giá (₫)
            <input className={field} name="price" type="number" value={form.price} onChange={change}
              required min="1" max="99999999999" step="1" inputMode="numeric" />
          </label>
          <label className="text-xs font-bold">
            Thuế (%)
            <input className={field} name="tax" type="number" value={form.tax} onChange={change}
              required min="0" max="100" step="0.01" inputMode="decimal" />
          </label>
        </div>
        <label className="block text-xs font-bold">
          Đơn vị
          <select className={field} name="unitOfMeasure" value={form.unitOfMeasure} onChange={change} required>
            {[...new Set([...units, form.unitOfMeasure])].map(unit => <option key={unit}>{unit}</option>)}
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 text-xs font-bold">
          <input className="size-4 accent-violet-700" name="showOnKds" type="checkbox" checked={form.showOnKds} onChange={change} />
          Hiện trên màn hình pha chế
        </label>
      </fieldset>
      {draft.similar?.length > 0 && (
        <div className="rounded-lg bg-amber-100 p-2 text-xs text-amber-950">
          <p className="font-bold">Kiểm tra các món có tên gần giống</p>
          <ul className="mt-1 space-y-1">
            {draft.similar.map(({ name, price, isActive }, index) => (
              <li className="break-words" key={index}>{name} · {formatVND(price)}{!isActive && ' · Ngừng bán'}</li>
            ))}
          </ul>
        </div>
      )}
      {error && <p className="break-words text-xs font-semibold text-red-800" role="alert">{error}</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" className="min-h-11 rounded-lg px-3 text-xs font-bold text-violet-900 disabled:opacity-50"
          disabled={disabled} onClick={onCancel}>Hủy</button>
        <button type="submit" className="min-h-11 rounded-lg bg-violet-700 px-3 text-xs font-bold text-white disabled:opacity-50"
          disabled={disabled || form.name.trim().length < 2 || !draft.categories.length}>
          {saving ? 'Đang thêm món…' : 'Xác nhận thêm món'}
        </button>
      </div>
    </form>
  );
}
