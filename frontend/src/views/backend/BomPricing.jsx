import { useId, useRef, useState } from 'react';
import { BadgeDollarSign, History, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { formatVND } from '../../utils/currency';
import { searchText } from '../../utils/search';

const channelLabels = { onsite: 'Tại quán', takeaway: 'Mang đi', delivery: 'Giao hàng' };
const statusLabels = {
  missing: 'Thiếu công thức hoặc giá vốn',
  inactive: 'Ngừng bán',
  loss: 'Nguy cơ lỗ',
  highCost: 'Giá vốn cao',
  belowTarget: 'Dưới mục tiêu',
  reduce: 'Cân nhắc giảm',
  increase: 'Cân nhắc tăng',
  keep: 'Giữ giá',
};
const warn = new Set(['loss', 'highCost', 'belowTarget', 'missing']);
const labels = ['Giá hòa vốn', 'Đạt lãi 15%', 'Đạt lãi 20%', 'Đạt lãi 25%'];
const money = value => Number.isFinite(value) ? formatVND(Math.round(value)) : '—';
const percentage = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const percent = value => Number.isFinite(value) ? percentage.format(value) + '%' : '—';
const panel = 'min-w-0 rounded-2xl border border-brand-border bg-brand-card p-4 sm:p-5';
const control = 'min-h-11 min-w-0 rounded-xl border border-brand-border bg-brand-card px-3 py-2 text-sm text-brand-fg';
const button = control + ' font-bold hover:bg-brand-tint disabled:opacity-50';
const primary = button + ' bg-brand-tint';
const canChange = row => row.active && Number.isSafeInteger(row.suggested) && row.suggested > 0 && row.suggested !== row.price;

function Values({ rows }) {
  return <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
    {rows.map(([label, value]) => <div key={label} className="min-w-0 rounded-lg bg-brand-tint p-2">
      <dt className="text-xs text-brand-muted-fg">{label}</dt>
      <dd className="break-words font-bold tabular-nums">{value}</dd>
    </div>)}
  </dl>;
}

function PricingRow({ row, channel, checked, disabled, onToggle, onPreview }) {
  const values = row.channels?.[channel];
  const pricePoints = values ? [values.breakEven, values.p15, values.p20, values.p25] : [];
  return <article className={panel + ' space-y-3'}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <h3 className="min-w-0 break-words font-black">{row.name}</h3>
      <span className={'rounded-full px-2 py-1 text-xs font-bold ' + (warn.has(row.status)
        ? 'bg-amber-100 text-amber-950' : 'bg-brand-tint text-brand-fg')}>
        {statusLabels[row.status] ?? 'Cần rà soát'}
      </span>
    </div>
    <p className="text-xs text-brand-muted-fg">{row.segment ?? 'Chưa phân nhóm'}
      {Array.isArray(row.range) && ` · ${money(row.range[0])} – ${money(row.range[1])}`}
    </p>
    <Values rows={[
      ['Giá đang bán', money(row.price)],
      ['Giá đề xuất', money(row.suggested)],
      ['Vốn nguyên liệu', money(row.cost)],
      ['Biên lãi hiện tại', percent(values?.margin)],
    ]}/>
    {row.reason && <p className="text-sm">{row.reason}</p>}
    {channel === 'delivery' && values?.suggestedProfit < 0 && <p className="rounded-lg bg-amber-100 p-2 text-sm font-semibold text-amber-950">
      Giá đề xuất cho bán trực tiếp lỗ {money(-values.suggestedProfit)}/đơn khi giao qua nền tảng. Mức giá đạt 15% theo mô phỏng là {money(values.p15)}.
    </p>}
    {values && <details className="rounded-xl border border-brand-border p-3">
      <summary className="cursor-pointer py-1 text-sm font-bold">{channelLabels[channel]} · Chi phí và giá mục tiêu</summary>
      <div className="mt-2 space-y-2">
        <Values rows={[
          ['Nguyên liệu sau hao hụt', money(values.ingredientWithLoss)],
          ['Bao bì', money(values.packaging)],
          ['Chi phí trực tiếp', money(values.direct)],
          ['Tổng trước phí theo doanh thu', money(values.full)],
        ]}/>
        <Values rows={labels.map((label, index) => [label, money(pricePoints[index])])}/>
        <p className="text-sm">Lãi/đơn theo giá hiện tại {money(values.profit)} · Theo giá đề xuất {money(values.suggestedProfit)} ({percent(values.suggestedMargin)})</p>
      </div>
    </details>}
    {canChange(row) && <div className="flex flex-wrap items-center justify-between gap-2">
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={checked} onChange={onToggle} disabled={disabled} /> Chọn {row.name}
      </label>
      <button type="button" disabled={disabled} className={button} onClick={onPreview}>Duyệt món này</button>
    </div>}
  </article>;
}

function PriceChanges({ items }) {
  return <ul className="divide-y divide-brand-border">
    {items.map(item => <li key={item.productId} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2 text-sm">
      <span>{item.name}</span>
      <strong className="tabular-nums">{money(item.expectedPrice)} → {money(item.price)}</strong>
    </li>)}
  </ul>;
}

export default function BomPricing({ data }) {
  const { dishes, assumptions, history = [] } = data;
  const [channel, setChannel] = useState('onsite');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [segment, setSegment] = useState('');
  const [selected, setSelected] = useState(new Set());
  const [draft, setDraft] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(false);
  const draftTitle = useId();
  const draftPanel = useRef(null);
  const needle = searchText(query);
  const rows = dishes.filter(row => (!status || row.status === status) &&
    (!segment || row.segment === segment) && searchText(row.name).includes(needle));
  const groups = [...new Set(dishes.map(row => row.segment).filter(Boolean))];
  const selectedRows = dishes.filter(row => canChange(row) && selected.has(row.productId));
  const dishById = new Map(dishes.map(row => [row.productId, row]));
  const options = assumptions.channels[channel];
  const pickable = rows.filter(canChange);
  const busy = pending || Boolean(draft);

  async function withRequest(action) {
    if (request.current) return;
    request.current = true;
    setPending(true);
    setError('');
    try {
      await action();
    } catch (problem) {
      const message = problem?.error || problem?.message || 'Không thể xử lý thay đổi giá.';
      setError(message);
      toast.error(message);
    } finally {
      request.current = false;
      setPending(false);
    }
  }

  function preview(items, restoring = false) {
    return withRequest(async () => {
      const result = await api.post('/inventory/pricing/preview', { items });
      setDraft({ ...result, restoring });
      requestAnimationFrame(() => draftPanel.current?.focus());
    });
  }

  function previewRows(choices) {
    return preview(choices.map(row => ({ productId: row.productId, price: row.suggested, expectedPrice: row.price })));
  }

  function confirm() {
    return withRequest(async () => {
      const result = await api.post('/inventory/pricing/confirm', { token: draft.token });
      setDraft(null);
      setSelected(new Set());
      toast.success(result.text || 'Đã cập nhật giá bán.');
      window.dispatchEvent(new Event('cafe:admin-changed'));
    });
  }

  function toggle(id) {
    setSelected(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return <section aria-label="Định giá BOM 5.0" className="space-y-4">
    <header className={panel + ' space-y-3'}>
      <h2 className="flex items-center gap-2 text-xl font-black"><BadgeDollarSign size={23}/> Định giá thực đơn</h2>
      <Values rows={[
        ['Món đang bán', dishes.filter(row => row.active).length],
        ['Có đề xuất đổi giá', dishes.filter(canChange).length],
        ['Cần rà soát', dishes.filter(row => row.active && warn.has(row.status)).length],
        ['Biên lãi mục tiêu', percent(assumptions.target)],
      ]}/>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-1 text-sm font-bold">Kênh bán để so sánh</legend>
        {Object.entries(channelLabels).map(([key, label]) => <button key={key} type="button" className={channel === key ? primary : button}
          aria-pressed={channel === key} onClick={() => setChannel(key)}>{label}</button>)}
      </fieldset>
      <details className="text-sm">
        <summary className="cursor-pointer py-1 font-bold">Giả định chi phí · {channelLabels[channel]}</summary>
        <p className="my-2">Chi phí vận hành phân bổ {money(assumptions.overhead)}/phần · Chi phí phục vụ {money(options.serviceCost)}/phần</p>
        <Values rows={[
          ['Giảm giá', percent(options.discount)],
          ['Phí nền tảng', percent(options.platform)],
          ['Phí thanh toán', percent(options.payment)],
          ['Thuế mô phỏng', percent(options.tax)],
        ]}/>
        <p className="mt-2 text-brand-muted-fg">Các tỷ lệ và khoảng giá là giả định nội bộ dùng để mô phỏng. Giá hiện tại và đề xuất là giá niêm yết chung của món.</p>
      </details>
    </header>

    {draft && <section ref={draftPanel} tabIndex={-1} aria-labelledby={draftTitle} className={panel + ' space-y-3'}>
      <h3 id={draftTitle} className="text-lg font-black">{draft.restoring ? 'Duyệt khôi phục giá bán' : 'Duyệt thay đổi giá bán'}</h3>
      <p className="text-sm">Kiểm tra giá trước khi xác nhận. Giá mới sẽ áp dụng khi bán các đơn tiếp theo.</p>
      <PriceChanges items={draft.items}/>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={pending} onClick={confirm}>{pending ? 'Đang lưu…' : 'Xác nhận giá bán'}</button>
        <button type="button" className={button} disabled={pending} onClick={() => { setDraft(null); setError(''); }}>Hủy bản duyệt</button>
      </div>
    </section>}
    {error && <p role="alert" className={panel + ' font-semibold'}>{error}</p>}

    <div className={panel + ' space-y-3'}>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="flex items-center gap-2"><Search size={17} aria-hidden="true"/>
          <input aria-label="Tìm món theo tên" className={control + ' w-full'} type="search" placeholder="Tìm món theo tên" value={query} onChange={event => setQuery(event.target.value)}/>
        </label>
        <select aria-label="Nhóm định giá" className={control} value={segment} onChange={event => setSegment(event.target.value)}>
          <option value="">Tất cả nhóm</option>
          {groups.map(group => <option key={group}>{group}</option>)}
        </select>
        <select aria-label="Trạng thái đề xuất" className={control} value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">Tất cả trạng thái</option>
          {Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || !pickable.length} className={button}
          onClick={() => setSelected(previous => new Set([...previous, ...pickable.map(row => row.productId)]))}>Chọn đề xuất đang hiển thị</button>
        <button type="button" disabled={busy || !selectedRows.length} className={button} onClick={() => setSelected(new Set())}>Bỏ chọn</button>
        <button type="button" disabled={busy || !selectedRows.length} className={primary}
          onClick={() => previewRows(selectedRows)}>Duyệt {selectedRows.length} món đã chọn</button>
      </div>
    </div>

    <div className="grid gap-3 xl:grid-cols-2">
      {rows.map(row => <PricingRow key={row.productId} row={row} channel={channel} disabled={busy}
        checked={selected.has(row.productId)} onToggle={() => toggle(row.productId)} onPreview={() => previewRows([row])}/>)}
      {!rows.length && <p className={panel + ' text-sm'}>Không tìm thấy món theo bộ lọc.</p>}
    </div>

    <section className={panel + ' space-y-3'} aria-label="Lịch sử đổi giá">
      <h3 className="flex items-center gap-2 font-black"><History size={20}/> Lịch sử đổi giá</h3>
      {!history.length && <p className="text-sm text-brand-muted-fg">Chưa có lần đổi giá nào qua BOM 5.0.</p>}
      {history.map(entry => {
        const restorable = entry.items.filter(item => {
          const current = dishById.get(item.productId);
          return current?.active && current.price === item.price && item.expectedPrice > 0;
        });
        return <details key={entry.id} className="rounded-xl border border-brand-border p-3">
          <summary className="cursor-pointer py-1 font-bold">
            {new Date(entry.date).toLocaleString('vi-VN')} · {entry.items.length} món
          </summary>
          <PriceChanges items={entry.items}/>
          <button type="button" className={button} disabled={busy || !restorable.length} onClick={() =>
            preview(restorable.map(({ productId, price, expectedPrice }) => ({ productId, price: expectedPrice, expectedPrice: price })), true)
          }>Duyệt khôi phục {restorable.length} món</button>
          {restorable.length < entry.items.length && <p className="mt-2 text-xs text-brand-muted-fg">
            Chỉ khôi phục món đang bán có giá hiện tại khớp với lần thay đổi này.
          </p>}
        </details>;
      })}
    </section>
  </section>;
}
