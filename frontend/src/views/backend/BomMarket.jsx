import { useMemo, useState } from 'react';
import { Calculator, ExternalLink, Search, Store } from 'lucide-react';
import toast from 'react-hot-toast';
import ActionDraft from '../../components/ai/ActionDraft';
import api from '../../api/client';
import { formatVND } from '../../utils/currency';
import { searchText } from '../../utils/search';

const panel = 'rounded-2xl border border-brand-border bg-brand-card p-4 sm:p-5';
const input = 'min-h-11 w-full min-w-0 rounded-xl border border-brand-border bg-brand-card px-3 py-2 text-sm text-brand-fg';
const button = 'min-h-11 rounded-xl border border-brand-border bg-brand-card px-3 py-2 text-sm font-bold hover:bg-brand-tint disabled:opacity-50';
const labels = { wholesale: 'Giá sỉ công khai', list: 'Giá niêm yết', estimate: 'Ước tính', unknown: 'Chưa có giá' };
const decimals = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const qty = value => Number.isFinite(value) ? decimals.format(value) : '—';
const cash = value => Number.isFinite(value) ? formatVND(value) : '—';
const source = value => typeof value === 'string' && /^https?:\/\//i.test(value) ? value : null;

function NumberField({ label, value, onChange, max = 1e12 }) {
  return <label className="block min-w-0 text-xs font-semibold">{label}
    <input className={input + ' mt-1 tabular-nums'} type="number" min={0} max={max} step="any"
      value={value ?? ''} onChange={event => {
        const { valueAsNumber, validity } = event.currentTarget;
        onChange(validity.valid && Number.isFinite(valueAsNumber) ? valueAsNumber : null);
      }}/>
  </label>;
}

function Metric({ label, value }) {
  return <div className="min-w-0 rounded-xl bg-brand-tint p-3 text-xs">
    {label}<strong className="mt-1 block break-words text-base tabular-nums">{value}</strong>
  </div>;
}

function QuoteCard({ material, chosen, onChoose }) {
  return <details className={panel}>
    <summary className="cursor-pointer font-bold">{material.name}
      <span className="block text-xs font-normal text-brand-muted-fg">
        Hiện tại {cash(material.cost)}/{material.unit} · Dự kiến {cash(chosen?.unitCost ?? material.newCost)}/{material.unit}
      </span>
    </summary>
    <p className="mt-3 text-sm text-brand-muted-fg">{material.reference
      ? 'Nguồn mặc định · ' + material.reference.vendor + ' · ' + labels[material.reference.kind]
      : 'Giữ giá kho. Bạn vẫn có thể thử các báo giá quy đổi được bên dưới.'}</p>
    <div className="mt-3 space-y-3">
      {material.quotes.map((quote, index) => <div key={index} className="space-y-2 rounded-xl border border-brand-border p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>{[quote.brand, quote.vendor].filter(Boolean).join(' · ') || material.name}</strong>
          <span className="rounded-full bg-brand-tint px-2 py-1 text-xs">{labels[quote.kind] ?? labels.unknown}</span>
        </div>
        <p>{quote.pack || 'Chưa rõ quy cách'} · {cash(quote.price)}</p>
        <p className="text-xs text-brand-muted-fg">
          Dùng được {qty(quote.usable)} {quote.unit || material.unit} · {cash(quote.unitCost)}/{material.unit}
        </p>
        {(quote.minimum || quote.sku) && <p className="text-xs">{[quote.minimum, quote.sku && 'Mã ' + quote.sku].filter(Boolean).join(' · ')}</p>}
        {quote.note && <p className="text-xs text-brand-muted-fg">{quote.note}</p>}
        <div className="flex flex-wrap gap-2">
          {source(quote.url) && <a href={source(quote.url)} target="_blank" rel="noreferrer"
            className={button + ' inline-flex items-center gap-1'}>Nguồn giá <ExternalLink size={14}/></a>}
          {Number.isFinite(quote.unitCost) && <button type="button" className={button} aria-pressed={chosen === quote}
            onClick={() => onChoose(chosen === quote ? null : quote)}>
            {chosen === quote ? 'Bỏ giá thử' : 'Dùng để thử'}
          </button>}
        </div>
      </div>)}
      {!material.quotes.length && <p className="text-sm">Chưa có báo giá đối chiếu.</p>}
    </div>
  </details>;
}

function Approve({ row }) {
  const [options, setOptions] = useState({ price: true, recipe: true, costs: true });
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function request(payload) {
    setBusy(true);
    setError('');
    try {
      if (payload) {
        const result = await api.post('/ai/actions', { ...payload, token: draft.token }, { timeout: 15000 });
        toast.success(result.text || 'Đã lưu thay đổi');
        setDraft(null);
        window.dispatchEvent(new Event('cafe:admin-changed'));
      } else {
        const result = await api.post('/ai/bom4-preview', { recipeId: row.recipeId, ...options });
        if (result.actionDraft) setDraft(result.actionDraft);
        else setError(result.text || 'Chưa có thay đổi để duyệt.');
      }
    } catch (err) {
      setError(err.error || err.message || 'Không thể xử lý bản duyệt.');
    } finally {
      setBusy(false);
    }
  }
  if (draft) return <ActionDraft draft={draft} disabled={busy} saving={busy}
    error={error} onConfirm={request} onCancel={() => { setDraft(null); setError(''); }}/>;
  return <div className="space-y-2 rounded-xl border border-brand-border p-3">
    <div className="flex flex-wrap gap-x-4">
      {Object.entries({ price: 'Giá bán', recipe: 'Định lượng', costs: 'Giá vốn dùng chung' }).map(([key, label]) =>
        <label key={key} className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={options[key]} onChange={event => {
            const checked = event.currentTarget.checked;
            setOptions(previous => ({ ...previous, [key]: checked }));
          }}/>{label}
        </label>)}
    </div>
    <button type="button" className={button} disabled={busy || !Object.values(options).some(Boolean)}
      onClick={() => request(null)}>{busy ? 'Đang tạo bản duyệt…' : 'Lập bản duyệt từ đề xuất mặc định'}</button>
    <p className="text-xs text-brand-muted-fg">Các ô nhập và lựa chọn báo giá trên màn hình chỉ dùng để mô phỏng. Sửa số cần lưu trên bản duyệt trước khi xác nhận.</p>
    {error && <p role="alert" className="text-sm font-semibold">{error}</p>}
  </div>;
}

function DishCard({ row, choiceByName, takeaway, overhead, fees, target }) {
  const [trialPrice, setTrialPrice] = useState(undefined);
  const [quantities, setQuantities] = useState({});
  const price = trialPrice === undefined ? row.newPrice : trialPrice;
  const lines = row.lines.map((line, index) => {
    const quantity = Object.hasOwn(quantities, index) ? quantities[index] : line.newQty;
    const cost = choiceByName[line.name]?.unitCost ?? line.newCost;
    return { ...line, quantity, amount: quantity == null || cost == null ? null : quantity * cost };
  });
  const ingredients = lines.every(line => Number.isFinite(line.amount)) ? lines.reduce((sum, line) => sum + line.amount, 0) : null;
  const discounted = 1 - (fees?.discount ?? 0) / 100;
  const net = 1 - ((fees?.platform ?? 0) + (fees?.payment ?? 0) + (fees?.tax ?? 0)) / 100;
  const loss = 1 - (row.lossPercent ?? 0) / 100;
  const full = ingredients == null || loss <= 0 ? null : ingredients / loss + (takeaway ? row.packaging ?? 0 : 0) + overhead;
  const breakEven = full != null && discounted * net > 0 ? Math.ceil(full / (discounted * net)) : null;
  const factor = discounted * (net - target / 100);
  const floor = full != null && factor > 0 ? Math.ceil(full / factor / 1000) * 1000 : null;
  const margin = full != null && discounted * price > 0 ? 100 * (net - full / (discounted * price)) : null;
  return <details className={panel}>
    <summary className="cursor-pointer font-bold">{row.name}{row.variant && ' · ' + row.variant}
      <span className="block text-xs font-normal text-brand-muted-fg">
        {row.active === false && 'Ngừng bán · '}{row.size} · Giá hiện tại {cash(row.price)} · Đề xuất {cash(row.newPrice)}
      </span>
    </summary>
    <div className="mt-3 space-y-3">
      <p className="text-sm">{row.note}</p>
      <p className="text-sm">Giá vốn nguyên liệu hiện tại {cash(row.cost)} · Hao hụt {row.lossPercent}% · Bao bì {cash(takeaway ? row.packaging : 0)}</p>
      {ingredients != null && row.price > 0 && <p className="text-sm font-semibold">
        Nguyên liệu chiếm {qty(100 * ingredients / row.price)}% giá bán hiện tại · Giá vốn trực tiếp gồm hao hụt và bao bì {cash(full == null ? null : full - overhead)}
      </p>}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Metric label="Nguyên liệu dự kiến" value={cash(ingredients)}/>
        <Metric label="Giá hòa vốn" value={cash(breakEven)}/>
        <Metric label={'Giá đạt biên ' + target + '%'} value={cash(floor)}/>
        <Metric label="Biên lãi dự kiến" value={margin == null ? '—' : qty(margin) + '%'}/>
      </div>
      {margin != null && margin < target && <p className="rounded-xl bg-brand-tint p-3 text-sm font-semibold">
        {margin < 0 ? 'Kịch bản này chưa hòa vốn.' : 'Biên lãi dự kiến dưới mục tiêu.'}
      </p>}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {lines.map((line, index) => <div key={index} className="rounded-xl border border-brand-border p-3">
          <NumberField label={line.name + ' (' + line.unit + ')'} value={line.quantity}
            onChange={value => setQuantities(previous => ({ ...previous, [index]: value }))}/>
          <p className="mt-2 text-xs text-brand-muted-fg">Hiện tại {qty(line.qty)} {line.unit} · Dự kiến {cash(line.amount)}</p>
        </div>)}
      </div>
      <div className="max-w-xs"><NumberField label="Giá bán thử (đ)" value={price} onChange={setTrialPrice}/></div>
      {row.active !== false && <Approve row={row}/>}
    </div>
  </details>;
}

export default function BomMarket({ data }) {
  const [section, setSection] = useState('quotes');
  const [query, setQuery] = useState('');
  const [choiceByName, setChoices] = useState({});
  const [takeaway, setTakeaway] = useState(true);
  const needle = searchText(query);
  const materials = useMemo(() => data.materials.filter(material => searchText([
    material.name, ...material.quotes.flatMap(quote => [quote.vendor, quote.brand, quote.sku]),
  ].filter(Boolean).join(' ')).includes(needle)), [data.materials, needle]);
  const dishes = data.dishes.filter(row => searchText([row.name, row.variant, row.size].join(' ')).includes(needle));
  return <section aria-label="Rà soát BOM 4.0" className="space-y-4">
    <div className={panel + ' space-y-3'}>
      <div className="flex flex-wrap items-center gap-2 text-xl font-black"><Calculator size={22}/> Rà soát giá vốn và giá bán</div>
      <p className="text-sm text-brand-muted-fg">Báo giá công khai có thể thay đổi theo số lượng và chưa mặc định kèm phí vận chuyển. Giá đề xuất tính cho mang đi theo mục tiêu {data.target}% và bộ chi phí mô phỏng. Giá hòa vốn đã tính vận hành phân bổ.</p>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">Cách tính và giả định chi phí</summary>
        <p className="mt-2">Phân bổ {cash(data.overhead)}/phần từ 34,3 triệu đồng cho 3.000 phần/tháng. Giả định giảm giá {data.fees.discount}%, phí nền tảng {data.fees.platform}%, phí thanh toán {data.fees.payment}% và thuế {data.fees.tax}%. Đây là số thử, chưa đối chiếu với hóa đơn và chi phí thực tế của quán.</p>
        <p className="mt-2">Kịch bản giá vốn cao ưu tiên giá sỉ, sau đó đến giá niêm yết cùng đơn vị, chỉ chọn giá cao hơn giá kho tối đa 60%. Giá thấp hơn vẫn có thể chọn để thử. Giá bán gợi ý lấy mức cao hơn giữa giá tham khảo nội bộ và giá đạt biên mục tiêu, làm tròn lên nghìn đồng.</p>
        <p className="mt-2">{data.materials.filter(m => m.reference).length} nguyên liệu dùng báo giá trong mô phỏng. Các nguyên liệu còn lại giữ giá kho.</p>
      </details>
      <div className="grid gap-2 sm:grid-cols-2">
        <Metric label="Nguyên liệu đối chiếu" value={data.materials.length}/>
        <Metric label="Công thức rà soát" value={data.dishes.length}/>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={button} aria-pressed={section === 'quotes'} onClick={() => { setSection('quotes'); setQuery(''); }}>
        <Store size={15} className="mr-1 inline"/> Báo giá và quy cách
      </button>
      <button type="button" className={button} aria-pressed={section === 'dishes'} onClick={() => { setSection('dishes'); setQuery(''); }}>
        Công thức và giá bán
      </button>
      {section === 'dishes' && <label className="flex min-h-11 items-center gap-2 px-2 text-sm">
        <input type="checkbox" checked={takeaway} onChange={e => setTakeaway(e.target.checked)}/> Tính bao bì mang đi
      </label>}
    </div>
    <label className="relative block max-w-xl">
      <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5"/>
      <input type="search" className={input + ' pl-9'} value={query} onChange={event => setQuery(event.target.value)}
        aria-label={section === 'quotes' ? 'Tìm nguyên liệu hoặc nhà cung cấp' : 'Tìm món'}
        placeholder={section === 'quotes' ? 'Tìm nguyên liệu hoặc nhà cung cấp' : 'Tìm món'}/>
    </label>
    {section === 'quotes' ? materials.map(material =>
      <QuoteCard key={material.id} material={material} chosen={choiceByName[material.name]}
        onChoose={quote => setChoices(previous => ({ ...previous, [material.name]: quote }))}/>)
      : dishes.map(row => <DishCard key={row.recipeId} row={row} choiceByName={choiceByName}
        takeaway={takeaway} overhead={data.overhead} fees={data.fees} target={data.target}/>)}
    {!(section === 'quotes' ? materials : dishes).length && <p className="text-sm">Không tìm thấy mục phù hợp.</p>}
  </section>;
}
