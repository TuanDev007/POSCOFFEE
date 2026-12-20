import WarehouseReport from './WarehouseReport';
import { searchText } from '../../utils/search';
import BomInvoices from './BomInvoices';
import BomCosts from './BomCosts';
import BomMarket from './BomMarket';
import BomPricing from './BomPricing';
import { Link } from 'react-router-dom';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, ArrowDownToLine, Box, FlaskConical, Package, Plus, RefreshCw, Search, Sparkles, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { formatVND } from '../../utils/currency';
import './Inventory.css';

const tabs = ['Tổng quan', 'Nguyên liệu', 'Công thức BOM', 'Sổ kho', 'Nhà cung cấp', 'Báo cáo', 'Dự báo', 'Giá vốn', 'Hóa đơn', 'Đối chiếu', 'BOM'];
const kinds = { IN: 'Nhập kho', OUT: 'Xuất kho', WASTE: 'Hao hụt', COUNT: 'Kiểm kê', MAKE: 'Sản xuất', RESERVE: 'Giữ nguyên liệu', RELEASE: 'Giải phóng', CONSUME: 'Tiêu hao', SALE: 'Tiêu hao bán hàng', CANCEL: 'Hủy món' };
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 });
const dateTime = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const dateOnly = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const panel = 'rounded-2xl border border-brand-border bg-brand-card p-4 sm:p-5';
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-brand-border bg-brand-card px-3 py-2 text-sm font-semibold text-brand-fg hover:bg-brand-tint disabled:opacity-50';
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-accent px-4 py-2 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50';
const control = 'min-h-11 w-full min-w-0 rounded-xl border border-brand-border bg-brand-card px-3 py-2 text-sm text-brand-fg';
const numeric = { type: 'number', step: 'any', min: '0' };
const positive = { ...numeric, min: '0.0001' };
const unitPrice = value => number.format(value)+' ₫';
const quantity = (value, unit = '') => value == null ? '—' : [number.format(Number(value)), unit].filter(Boolean).join(' ');
const time = (value, onlyDate) => value ? (onlyDate ? dateOnly : dateTime).format(new Date(value)) : '—';
const stock = material => Number(material.available ?? material.stock ?? 0);
const lowStock = material => stock(material) <= Number(material.min);
const lookup = rows => new Map(rows.map(row => [row.id, row]));

function Tabs({ tab, onChange, panelId }) {
  const ref = useRef(null);
  const refButtons = useRef([]);
  function select(index, focus = false) {
    onChange(index);
    const target = refButtons.current[index];
    if (focus) target.focus();
    const rail = ref.current;
    const start = target.getBoundingClientRect().left - rail.getBoundingClientRect().left + rail.scrollLeft;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    rail.scrollTo({ left: start - (rail.clientWidth - target.offsetWidth) / 2, behavior });
  }
  return <div className="ux u039" ref={ref}>
    <div className="u039-tabs" role="tablist" aria-label="Khu vực quản lý kho" style={{ '--tab-count': tabs.length, '--tab-index': tab }}>
      <span className="u039-pill" aria-hidden="true" />
      {tabs.map((name, index) => <button
        key={name} id={panelId + '-' + index} ref={node => { refButtons.current[index] = node; }}
        type="button" role="tab" aria-selected={index === tab} aria-controls={panelId} tabIndex={index === tab ? 0 : -1}
        className="u039-tab" onClick={() => select(index)}
        onKeyDown={event => {
          const target = { ArrowLeft: (index - 1 + tabs.length) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
          if (target === undefined) return;
          event.preventDefault();
          select(target, true);
        }}
      >{name}</button>)}
    </div>
  </div>;
}

function BomWorkspace({ data }) {
  const [pricing, setPricing] = useState(false);
  return <>
    <div role="group" aria-label="Chức năng BOM" className="grid grid-cols-2 gap-2 sm:max-w-md">
      <button type="button" className={pricing ? button : primary} aria-pressed={!pricing}
        onClick={() => setPricing(false)}>Rà soát giá vốn</button>
      <button type="button" className={pricing ? primary : button} aria-pressed={pricing}
        onClick={() => setPricing(true)}>Định giá bán</button>
    </div>
    <div hidden={pricing}>
      {data.bom4 ? <BomMarket data={data.bom4}/> : <Empty>Chưa có dữ liệu rà soát giá vốn.</Empty>}
    </div>
    <div hidden={!pricing}>
      {data.bom5 ? <BomPricing data={data.bom5}/> : <Empty>Chưa có dữ liệu định giá bán.</Empty>}
    </div>
  </>;
}

function Empty({ children }) {
  return <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-brand-border p-6 text-center text-sm text-brand-muted-fg">
    <Box size={22} aria-hidden="true" />{children}
  </div>;
}

const numericColumns = {
  'Tồn kho':[2,3,4,5], 'Công thức':[3,4], 'Sổ kho':[3,4], 'Giá vốn':[1,2,3,4,5],
  'Dự báo':[1,2,3,4], 'Hạn sử dụng theo lô':[2], 'Nguyên liệu dưới ngưỡng':[1],
};

function Table({ title, columns, rows, empty }) {
  const isNumber = i => numericColumns[title]?.includes(i);
  if (!rows.length) return <Empty>{empty}</Empty>;
  return <div role="region" aria-label={title} tabIndex={0} className="stock-list overflow-x-auto rounded-xl border border-brand-border">
    <table className="w-full border-collapse text-left text-sm">
      <caption className="sr-only">{title}</caption>
      <thead className="bg-brand-muted text-xs font-semibold text-brand-muted-fg">
        <tr>{columns.map((column,i) => <th data-number={isNumber(i)} className="whitespace-nowrap px-3 py-3" scope="col" key={column}>{column || 'Thao tác'}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-brand-border">
        {rows.map(({ id, cells }) => <tr key={id} className="hover:bg-brand-tint">
          {cells.map((cell, index) => <td key={index} data-number={isNumber(index)} data-label={columns[index]} className="px-3 py-3 align-middle"><div>{cell == null || cell === '' ? '—' : cell}</div></td>)}
        </tr>)}
      </tbody>
    </table>
  </div>;
}

const amounts = r => r.lines.map(l => quantity(l.qty, l.unit) + ' ' + l.name).join(', ');

function RecipeHistory({ previous, busy, save }) {
  const [selected, setSelected] = useState(null);
  return <div className="space-y-3">
    <p className="text-sm text-brand-muted-fg">Giá vốn được tính theo giá nguyên liệu hiện tại. Khi khôi phục, công thức đang dùng sẽ được lưu vào lịch sử.</p>
    {previous.map(old => <article key={old.id} className="space-y-3 rounded-xl border border-brand-border p-4">
      <h3 className="font-semibold">{time(old.date)}</h3>
      <p className="text-sm">{amounts(old)}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold">Giá vốn {formatVND(old.cost)}</span>
        {selected === old.id ? <div className="flex flex-wrap gap-2">
          <button className={button} disabled={busy} onClick={()=>setSelected(null)}>Hủy</button>
          <button className={primary} disabled={busy} onClick={()=>save('recipe', recipePayload(old))}>Xác nhận khôi phục</button>
        </div> : <button className={button} disabled={busy} onClick={()=>setSelected(old.id)}>Khôi phục</button>}
      </div>
    </article>)}
  </div>;
}

function RecipeTable({ recipes, dish, search, launch }) {
  const key = r => JSON.stringify([r.productId, r.materialId, r.variant || '']);
  const query = searchText(search);
  const matches = r => [dish(r), ...r.lines.map(l => l.name)].some(n => searchText(n).includes(query));
  const history = new Map();
  for (const r of recipes) {
    if (r.active) continue;
    const id = key(r);
    if (!history.has(id)) history.set(id, []);
    history.get(id).push(r);
  }
  const rows = [];
  for (const r of recipes) {
    if (!r.active) continue;
    const previous = history.get(key(r)) || [];
    const historyOnly = !matches(r);
    if (historyOnly && !previous.some(matches)) continue;
    rows.push({ id: r.id, cells: [
      dish(r),
      <span className={statusClass + ' inline-flex bg-brand-muted'}>Đang dùng</span>,
      historyOnly ? <>{amounts(r)}<small className="block">Khớp trong lịch sử</small></> : amounts(r),
      formatVND(r.cost), r.available,
      <div className="flex flex-wrap justify-end gap-2 whitespace-nowrap sm:flex-nowrap">
        {launch('recipe', 'Cập nhật', { recipe: r })}
        {previous.length > 0 && launch('history', 'Lịch sử ('+previous.length+')', {
          title: 'Lịch sử công thức · '+dish(r), previous: previous.sort((a,b)=>b.version-a.version)
        })}
      </div>
    ] });
  }
  return <Table title="Công thức" columns={['Món / bán thành phẩm','Trạng thái','Định lượng','Giá vốn','Có thể làm','']}
    empty={query ? 'Không tìm thấy công thức phù hợp.' : 'Thêm nguyên liệu rồi tạo công thức đầu tiên.'} rows={rows}/>;
}

function recipePayload({ productId, materialId, batchYield = 1, lossPercent = 0, variant, lines }) {
  const net = materialId ? batchYield * (1 - lossPercent / 100) : 1;
  return {
    ...(materialId ? { materialId, batchYield, lossPercent } : { productId }),
    variant: materialId ? '' : variant || '',
    lines: lines.map(line => ({ materialId: line.materialId, qty: Number(line.qty) * net })),
  };
}

function Section({ title, action, children }) {
  return <section className={panel}>
    <div className="stock-heading mb-4 flex min-h-11 flex-wrap items-center justify-between gap-3">
      <h2 className="font-outfit text-lg font-bold">{title}</h2>{action}
    </div>
    {children}
  </section>;
}

function Input({ label, options, onChange, ...props }) {
  return <label className="flex min-w-0 flex-col justify-end gap-1.5 text-sm font-semibold">
    <span className="block">{label}</span>
    {options ? <select {...props} className={control} onChange={onChange}>
      {options.map(([id, name]) => <option value={id} key={id}>{name}</option>)}
    </select> : <input {...props} className={control} onChange={onChange} />}
  </label>;
}

function Dialog({ title, busy, onClose, children }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-labelledby={id} onCancel={event => {
    event.preventDefault();
    if (!busy) onClose();
  }} className="inventory m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-3xl overflow-auto rounded-2xl border border-brand-border bg-brand-card p-0 text-brand-fg shadow-2xl backdrop:bg-[#1c120c]/60">
    <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-brand-border bg-brand-card p-4 sm:px-6">
      <h2 id={id} className="text-lg font-bold">{title}</h2>
      <button type="button" className={button} onClick={onClose} disabled={busy} aria-label="Đóng biểu mẫu"><X size={18} /></button>
    </div>
    <div className="p-4 sm:p-6">{children}</div>
  </dialog>;
}

const statusClass = 'whitespace-nowrap rounded-full border border-brand-border px-2 py-1 text-xs font-semibold';
function MaterialStatus({ material }) {
  if (stock(material) <= 0) return <span className={statusClass + ' bg-rose-100 text-rose-900'}>Hết nguyên liệu</span>;
  if (lowStock(material)) return <span className={statusClass + ' bg-amber-100 text-amber-900'}>Sắp hết</span>;
  return <span className={statusClass + ' bg-brand-muted text-brand-fg'}>Đủ hàng</span>;
}

function daysLeft(expiry) {
  const day = new Date(Date.now()+7*3600000).toISOString().slice(0,10);
  return (Date.parse(expiry)-Date.parse(day))/86400000;
}

function expiryStatus(expiry) {
  const remaining = daysLeft(expiry);
  if (remaining < 0) return <span className="font-bold text-rose-600">Đã hết hạn</span>;
  if (remaining <= 7) return <strong>{remaining ? 'Còn '+remaining+' ngày' : 'Hết hạn hôm nay'}</strong>;
  return 'Còn hạn';
}

function Overview({ materials, recipes, summary, costing, invoicing, audit, openTab, pendingCount }) {
  const [filter,setFilter] = useState('all');
  const alerts = materials.filter(lowStock).sort((a,b)=>Number(stock(a)>0)-Number(stock(b)>0));
  const out = alerts.filter(m=>stock(m)<=0).length;
  const enough = materials.length-alerts.length;
  const share = count => materials.length ? 100*count/materials.length : 0;
  const actions = [
    [7,'Vượt giá vốn mục tiêu',costing.dishes.filter(d=>d.overTarget).length+' món'],
    [8,'Công nợ nhà cung cấp',formatVND(invoicing.balances.reduce((n,v)=>n+v.balance,0))],
    [9,'Kiểm kê chờ duyệt',audit.reviews.filter(r=>r.status==='pending').length+' phiếu'],
    [2,'Chưa có BOM tiêu chuẩn',pendingCount+' món'],
  ];
  const metrics = [
    { label: 'Nguyên liệu', value: number.format(materials.length), icon: Package, tab: 1 },
    { label: 'Giá trị tồn kho', value: formatVND(summary.value), icon: Box, tab: 5 },
    { label: 'Cần bổ sung', value: number.format(alerts.length), icon: AlertTriangle, tab: 6 },
    { label: 'Công thức hiệu lực', value: number.format(recipes.filter(recipe => recipe.active).length), icon: FlaskConical, tab: 2 },
  ];
  const movements = [
    ['Nhập kho', Number(summary.received) || 0, 'bg-brand-quaternary'],
    ['Xuất kho', Number(summary.issued) || 0, 'bg-brand-accent'],
    ['Hao hụt', Number(summary.waste) || 0, 'bg-brand-tertiary'],
  ];
  const scale = Math.max(1, ...movements.map(([, amount]) => Math.abs(amount)));
  const datedLots = materials.flatMap(material => (material.lots || []).filter(lot => lot.expiry && Number(lot.qty) > 0).map(lot => ({ ...lot, material })));
  datedLots.sort((a, b) => a.expiry.localeCompare(b.expiry));
  const groups = [
    ['all','Tất cả',datedLots],
    ['soon','Trong 7 ngày',datedLots.filter(l=>daysLeft(l.expiry)>=0&&daysLeft(l.expiry)<=7)],
    ['past','Đã hết hạn',datedLots.filter(l=>daysLeft(l.expiry)<0)],
  ];
  const shown = groups.find(([id])=>id===filter)[2];
  return <div className="bom-overview space-y-4">
    <div className="stock-metrics grid grid-cols-2 gap-3 xl:grid-cols-4">
      {metrics.map(({ label, value, icon: Icon, tab }) => <button type="button" className={panel + ' stock-metric text-left hover:bg-brand-tint'} key={label} onClick={() => openTab(tab)}>
        <Icon size={20} className="mb-3 text-brand-link" aria-hidden="true" />
        <span className="block break-words text-xl font-extrabold sm:text-2xl">{value}</span>
        <span className="block text-sm text-brand-muted-fg">{label}</span>
      </button>)}
    </div>
    <div className="bom-dashboard">
      <Section title="Tình trạng nguyên liệu" action={<button className={button} onClick={()=>openTab(6)}>Kế hoạch nhập ↗</button>}>
        <div className="bom-health">
          <div className="bom-ring" aria-hidden="true" data-empty={!materials.length} style={{'--good':share(enough)+'%','--available':share(materials.length-out)+'%'}}>
            <span>{materials.length?Math.round(share(enough))+'%':'—'}<small>Đủ hàng</small></span>
          </div>
          <dl className="grow space-y-3">{[[enough,'Đủ hàng','var(--brand-quaternary)'],[alerts.length-out,'Sắp hết','var(--brand-tertiary)'],[out,'Hết hàng','#ce6251']].map(([count,label,color])=>
            <div key={label} className="flex items-center justify-between gap-2 text-sm">
              <dt className="flex items-center gap-2"><i className="size-2.5 rounded-full" style={{background:color}}/>{label}</dt><dd className="font-bold">{count}</dd>
            </div>)}</dl>
        </div>
        {alerts.length?<div className="max-h-60 overflow-auto"><Table title="Nguyên liệu dưới ngưỡng" columns={['Nguyên liệu','Khả dụng','Trạng thái']}
          rows={alerts.map(m=>({id:m.id,cells:[m.name,quantity(stock(m),m.unit),<MaterialStatus material={m}/>]}))}/></div>:
          <p className="rounded-xl bg-brand-tint p-3 text-sm">{materials.length?'Tất cả nguyên liệu đều trên ngưỡng tối thiểu.':'Chưa có nguyên liệu trong kho.'}</p>}
      </Section>
      <Section title="Theo dõi vận hành">
        <div className="divide-y divide-brand-border">{actions.map(([id,label,value])=>
          <button type="button" key={id} className="bom-task hover:bg-brand-tint" onClick={()=>openTab(id)}>
            <span>{label}</span><strong>{value}</strong><span aria-hidden="true">›</span>
          </button>)}</div>
      </Section>
      <Section title="Biến động kho · 30 ngày" action={<button className={button} onClick={()=>openTab(3)}>Sổ kho ↗</button>}>
        <div className="space-y-4">{movements.map(([label, value, color]) => <div key={label}>
          <div className="mb-1 flex justify-between gap-2 text-sm"><span>{label}</span><strong>{formatVND(value)}</strong></div>
          <div className="h-2 overflow-hidden rounded-full bg-brand-muted" aria-hidden="true">
            <div className={'h-full rounded-full ' + color} style={{ width: Math.abs(value) / scale * 100 + '%' }} />
          </div>
        </div>)}</div>
      </Section>
      <Section title="Hạn sử dụng theo lô">
        <div className="mb-3 flex flex-wrap gap-2">{groups.map(([id,label,list])=>
          <button key={id} type="button" aria-pressed={filter===id} className={filter===id?primary:button} onClick={()=>setFilter(id)}>{label} · {list.length}</button>)}</div>
        <div className="max-h-72 overflow-auto">
          <Table title="Hạn sử dụng theo lô" columns={['Nguyên liệu', 'Lô', 'Còn lại', 'Hạn sử dụng', 'Tình trạng']} empty={filter==='all'?'Chưa có lô đang tồn kèm hạn sử dụng.':'Không có lô thuộc nhóm này.'}
            rows={shown.map(lot => ({ id: lot.id, cells: [lot.material.name, lot.code || '—', quantity(lot.qty, lot.material.unit), time(lot.expiry, true), expiryStatus(lot.expiry)] }))} />
        </div>
      </Section>
    </div>
  </div>;
}

function ConfigureMaterial({ row, data, save, busy }) {
  const groupId = useId();
  return <form className="grid gap-4 sm:grid-cols-2" onSubmit={event => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    save('material', { ...fields, id: row?.id, min: Number(fields.min), factor: Number(fields.factor) });
  }}>
    <Input label="Tên nguyên liệu" name="name" defaultValue={row?.name} required maxLength={100} />
    <Input label="Mã nguyên liệu" name="code" defaultValue={row?.code} placeholder="Tự tạo nếu để trống" maxLength={40} />
    <Input label="Nhóm nguyên liệu" name="category" defaultValue={row?.category} list={groupId} maxLength={60} />
    <datalist id={groupId}>{[...new Set(data.materials.map(item => item.category).filter(Boolean))].map(group => <option value={group} key={group} />)}</datalist>
    <Input label="Vị trí lưu kho" name="location" defaultValue={row?.location} maxLength={100} />
    <Input label="Đơn vị cơ sở" name="unit" readOnly={!!row} defaultValue={row?.unit} placeholder="g, ml, cái" required maxLength={20} />
    <Input label="Đơn vị nhập" name="buyUnit" defaultValue={row?.buyUnit} placeholder="kg, lít, thùng" maxLength={20} />
    <Input label="Số đơn vị cơ sở trên 1 đơn vị nhập" name="factor" {...positive} defaultValue={row?.factor ?? 1} required />
    <Input label="Ngưỡng tồn tối thiểu (đơn vị cơ sở)" name="min" {...numeric} defaultValue={row?.min ?? 0} required />
    <Input label="Nhà cung cấp" name="supplierId" defaultValue={row?.supplierId ?? ''} options={[['', 'Chưa chọn'], ...data.suppliers.map(item => [item.id, item.name])]} />
    <Input label="Đường dẫn ảnh" name="image" type="url" defaultValue={row?.image} />
    <div className="sm:col-span-2"><button className={primary} disabled={busy}>Lưu nguyên liệu</button></div>
  </form>;
}

function ConfigureSupplier({ row, save, busy }) {
  return <form className="space-y-4" onSubmit={event => {
    event.preventDefault();
    save('supplier', { ...Object.fromEntries(new FormData(event.currentTarget)), id: row?.id });
  }}>
    <Input label="Tên nhà cung cấp" name="name" defaultValue={row?.name} required maxLength={120} />
    <Input label="Điện thoại" name="phone" type="tel" defaultValue={row?.phone} maxLength={40} />
    <Input label="Địa chỉ" name="address" defaultValue={row?.address} maxLength={250} />
    <button className={primary} disabled={busy}>Lưu nhà cung cấp</button>
  </form>;
}

function Movement({ selection, data, save, busy }) {
  const [kind, setKind] = useState(selection.kind || 'IN');
  const [materialId, setMaterialId] = useState(selection.material?.id || '');
  const [buy, setBuy] = useState(false);
  const material = data.materials.find(row => row.id === materialId);
  const incoming = kind === 'IN';
  const counting = kind === 'COUNT';
  const make = kind === 'MAKE';
  const canSelectLot = !incoming && !make;
  const unit = incoming && buy ? (material?.buyUnit || material?.unit) : material?.unit;
  const makeMaterials = new Set(data.recipes.filter(recipe => recipe.active && recipe.materialId).map(recipe => recipe.materialId));
  const choices = make ? data.materials.filter(row => makeMaterials.has(row.id)) : data.materials;
  return <form className="grid gap-4 sm:grid-cols-2" onSubmit={event => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    save('move', { ...fields, kind, materialId, buy: incoming && buy, qty: Number(fields.qty), unitCost: incoming ? Number(fields.unitCost) : undefined });
  }}>
    <Input label="Nghiệp vụ" value={kind} onChange={event => {
      setKind(event.target.value);
      setBuy(false);
      if (event.target.value === 'MAKE' && !makeMaterials.has(materialId)) setMaterialId('');
    }} options={['IN', 'OUT', 'WASTE', 'COUNT', 'MAKE'].map(key => [key, kinds[key]])} />
    <Input label={make ? 'Bán thành phẩm' : 'Nguyên liệu'} value={materialId} required onChange={event => {setMaterialId(event.target.value); setBuy(false);}}
      options={[['', 'Chọn nguyên liệu'], ...choices.map(row => [row.id, row.name])]} />
    {incoming && material?.buyUnit && <label className="flex items-center gap-2 sm:col-span-2">
      <input type="checkbox" checked={buy} onChange={event => setBuy(event.target.checked)} />
      Nhập theo {material.buyUnit} · 1 {material.buyUnit} = {quantity(material.factor, material.unit)}
    </label>}
    {canSelectLot && <Input key={materialId + kind} label="Lô" name="lotId" options={[
      ['', counting ? 'Kiểm kê tổng tồn' : 'Tự chọn theo hạn sử dụng'],
      ...(material?.lots || []).filter(lot => Number(lot.qty) > 0).map(lot => [lot.id, (lot.code || 'Lô không mã') + ' · ' + quantity(lot.qty, material.unit)]),
    ]} />}
    <Input name="qty" label={(counting ? 'Số lượng kiểm đếm thực tế' : make ? 'Số lượng sản xuất' : 'Số lượng') + (unit ? ' (' + unit + ')' : '')}
      {...(counting ? numeric : positive)} required />
    {incoming && <Input label={'Đơn giá nhập (đ' + (unit ? '/' + unit : '') + ')'} name="unitCost" {...numeric} required />}
    {incoming && <Input key={materialId} label="Nhà cung cấp" name="supplierId" defaultValue={material?.supplierId || ''}
      options={[['', 'Chưa chọn'], ...data.suppliers.map(row => [row.id, row.name])]} />}
    {(incoming || make) && <Input label="Mã lô" name="lot" maxLength={50} />}
    {(incoming || make) && <Input label="Hạn sử dụng" name="expiry" type="date" />}
    <Input label="Lý do / ghi chú" name="reason" required={!incoming && !make} maxLength={250} />
    {counting && <><Input label="Ca kiểm đếm" name="sessionId" options={[[ '', 'Không gắn ca'],...data.audit.sessions.map(s=>[s.id,time(s.openedAt)+(s.closedAt?' · Đã đóng':' · Đang mở')])]}/>
      <p className="text-sm text-brand-muted-fg sm:col-span-2">Phiếu sẽ chờ duyệt tại Đối chiếu. Chưa điều chỉnh tồn khi gửi.</p></>}
    {make && <p className="text-sm text-brand-muted-fg sm:col-span-2">Sản xuất sẽ xuất nguyên liệu theo công thức đang áp dụng và nhập bán thành phẩm vào kho.</p>}
    <div className="sm:col-span-2"><button className={primary} disabled={busy || !materialId}>Xác nhận {kinds[kind].toLowerCase()}</button></div>
  </form>;
}

function RecipeEditor({ recipe, data, save, busy }) {
  const nextId = useRef(recipe?.lines.length ?? 1);
  const [semi, setSemi] = useState(Boolean(recipe?.materialId));
  const [target, setTarget] = useState(recipe?.productId || recipe?.materialId || '');
  const [lines, setLines] = useState(() => (recipe?.lines || [{ materialId: '', qty: '' }]).map((line, key) => ({ ...line, key })));
  const materials = lookup(data.materials);
  const targets = semi ? data.materials : data.products;
  const cost = lines.reduce((sum, line) => sum + Number(line.qty) * Number(materials.get(line.materialId)?.cost || 0), 0);
  const invalid = lines.some(line => !line.materialId || Number(line.qty) <= 0) ||
    new Set(lines.map(line => line.materialId)).size !== lines.length || (semi && lines.some(line => line.materialId === target));
  function update(key, field, value) {
    setLines(current => current.map(line => line.key === key ? { ...line, [field]: value } : line));
  }
  return <form className="space-y-4" onSubmit={event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    save('recipe', recipePayload({
      ...(semi ? { materialId: target, batchYield:recipe?.batchYield, lossPercent:recipe?.lossPercent } : { productId: target }),
      variant: semi ? '' : String(fields.get('variant') || '').trim(),
      lines,
    }));
  }}>
    <div className="grid gap-4 sm:grid-cols-2">
      <Input label="Loại công thức" value={semi ? 'semi' : 'product'} options={[['product', 'Món bán'], ['semi', 'Bán thành phẩm']]} onChange={event => {
        setSemi(event.target.value === 'semi'); setTarget('');
      }} />
      <Input label={semi ? 'Nguyên liệu đầu ra' : 'Món áp dụng'} value={target} required onChange={event => setTarget(event.target.value)}
        options={[['', 'Chọn sản phẩm'], ...targets.map(row => [row.id, row.name])]} />
      {!semi && <Input label="Size / topping (không bắt buộc)" name="variant" placeholder="Để trống cho công thức chuẩn" defaultValue={recipe?.variant} maxLength={50} />}
    </div>
    <p className="text-sm text-brand-muted-fg">{semi
      ? 'Nhập định lượng cần cho một đơn vị cơ sở của bán thành phẩm đầu ra.'
      : 'Nhập định lượng cho một phần. Với công thức biến thể, dùng đúng tên size hoặc topping sẽ áp dụng trên món.'}</p>
    <div className="space-y-2">
      {lines.map(line => <div key={line.key} className="flex flex-wrap items-end gap-2 rounded-xl border border-brand-border p-3">
        <div className="min-w-32 flex-[2]"><Input label="Nguyên liệu" value={line.materialId} required onChange={event => update(line.key, 'materialId', event.target.value)}
          options={[['', 'Chọn nguyên liệu'], ...data.materials.filter(row => !semi || row.id !== target).map(row => [row.id, row.name + ' · ' + row.unit])]} /></div>
        <div className="min-w-24 flex-1"><Input label={'Định lượng ' + (materials.get(line.materialId)?.unit || '')}
          {...positive} value={line.qty} required onChange={event => update(line.key, 'qty', event.target.value)} /></div>
        <button type="button" className={button} disabled={lines.length === 1} aria-label="Bỏ dòng nguyên liệu"
          onClick={() => setLines(current => current.filter(item => item.key !== line.key))}><X size={17} /></button>
      </div>)}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={button} onClick={() => {
        const key = nextId.current++;
        setLines(current => [...current, { materialId: '', qty: '', key }]);
      }}><Plus size={16} />Thêm nguyên liệu</button>
      <span className="text-sm font-semibold">Giá vốn theo tồn hiện tại {formatVND(cost)}</span>
    </div>
    <button className={primary} disabled={busy || invalid || !target}>Lưu phiên bản công thức</button>
  </form>;
}

function Receipt({ rows, data, save, busy }) {
  const [lines, setLines] = useState(() => rows.map(row => ({
    materialId: row.id, qty: String(row.suggested), unitCost: '', lot: '', expiry: '', supplierId: row.supplierId || '',
  })));
  const materials = lookup(data.materials);
  function update(id, field, value) {
    setLines(current => current.map(row => row.materialId === id ? { ...row, [field]: value } : row));
  }
  return <form className="space-y-4" onSubmit={event => {
    event.preventDefault();
    save('receipt', { lines: lines.map(line => ({ ...line, kind: 'IN', buy: false, qty: Number(line.qty), unitCost: Number(line.unitCost), reason: 'Nhập theo dự báo tồn kho' })) });
  }}>
    <p className="text-sm text-brand-muted-fg">Nhập lượng và giá thực nhận theo đơn vị cơ sở. Kho sẽ tăng khi bạn xác nhận phiếu nhập.</p>
    {lines.map(line => {
      const material = materials.get(line.materialId);
      return <fieldset className="rounded-xl border border-brand-border p-3" key={line.materialId}>
        <legend className="px-2 font-semibold">{material.name}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={'Số lượng (' + material.unit + ')'} value={line.qty} {...positive} required onChange={event => update(line.materialId, 'qty', event.target.value)} />
          <Input label={'Đơn giá thực tế (đ/' + material.unit + ')'} value={line.unitCost} {...numeric} required onChange={event => update(line.materialId, 'unitCost', event.target.value)} />
          <Input label="Mã lô" value={line.lot} onChange={event => update(line.materialId, 'lot', event.target.value)} />
          <Input label="Hạn sử dụng" type="date" value={line.expiry} onChange={event => update(line.materialId, 'expiry', event.target.value)} />
          <Input label="Nhà cung cấp" value={line.supplierId} onChange={event => update(line.materialId, 'supplierId', event.target.value)}
            options={[['', 'Chưa chọn'], ...data.suppliers.map(row => [row.id, row.name])]} />
        </div>
        <button type="button" className={button + ' mt-3'} onClick={() => setLines(current => current.filter(row => row.materialId !== line.materialId))}>Bỏ dòng</button>
      </fieldset>;
    })}
    <button className={primary} disabled={busy || !lines.length}><ArrowDownToLine size={16} />Xác nhận nhập kho</button>
  </form>;
}

function AuditPanel({data,save,busy,launch}) {
  const {rows,reviews,sessions}=data.audit;
  const [session,setSession]=useState('');
  const [onlyLoss,setOnlyLoss]=useState(false);
  const [selected,setSelected]=useState(null);
  const filtered=reviews.filter(r=>!session||r.sessionId===session);
  const total=values=>formatVND(values.reduce((n,r)=>n+r.lossValue,0));
  const label=s=>time(s.openedAt)+' · '+(s.closedAt?'Đã đóng':'Đang mở');
  const labels={pending:'Chờ duyệt',approved:'Đã duyệt',rejected:'Từ chối'};
  const approved=filtered.filter(r=>r.status==='approved');
  const pending=filtered.filter(r=>r.status==='pending');
  const bySession=new Map();
  for(const review of reviews) {
    const key=review.sessionId||'other';
    if(!bySession.has(key)) bySession.set(key,{id:key,loss:0,count:0,waiting:0});
    const group=bySession.get(key);
    if(review.status==='approved'){group.loss+=review.lossValue;group.count++;}
    if(review.status==='pending') group.waiting++;
  }
  return <>
    <Section title="Phiếu kiểm kê" action={launch('move','Kiểm kê mới',{kind:'COUNT'})}>
      <div className="grid gap-3 md:grid-cols-2 items-end">
        <Input label="Lọc phiếu theo ca" value={session} onChange={e=>setSession(e.target.value)}
          options={[['','Tất cả các ca'],...sessions.map(s=>[s.id,label(s)])]} />
        <p className="text-sm py-2">{pending.length} chờ duyệt · Thiếu đã duyệt <b>{total(approved)}</b></p>
      </div>
      <p className="my-3 text-sm text-brand-muted-fg">Chỉ phiếu được duyệt mới thay đổi tồn. Ca ghi nhận là ca kiểm đếm, chưa xác định nguyên nhân chênh lệch.</p>
      <Table title="Phiếu kiểm kê" columns={['Thời điểm / ca','Nguyên liệu','Sổ / đếm','Chênh lệch','Người đếm','Xử lý']} empty="Chưa có phiếu kiểm kê trong phạm vi này."
        rows={filtered.map(r=>({id:r.id,cells:[
          <div>{time(r.date)}<div className="text-xs">{r.sessionId?time(sessions.find(s=>s.id===r.sessionId)?.openedAt)||r.sessionId:'Không gắn ca'}</div></div>,
          [r.name,r.lot].filter(Boolean).join(' · '),quantity(r.expected)+' / '+quantity(r.actual,r.unit),
          quantity(r.delta,r.unit),r.actor,<button className={button} onClick={()=>setSelected(r)}>{labels[r.status]}</button>
        ]}))}/>
      {selected&&<Dialog title={'Đối chiếu · '+selected.name} busy={busy} onClose={()=>setSelected(null)}>
        <div className="space-y-3">
          <p>{selected.actor} · {time(selected.date)} · {selected.lot||'Toàn bộ lô'}</p>
          <p>Sổ kho {quantity(selected.expected,selected.unit)} · Đếm {quantity(selected.actual,selected.unit)}</p>
          <p className="font-bold">Chênh lệch {quantity(selected.delta,selected.unit)} · Giá trị thiếu {formatVND(selected.lossValue)}</p>
          <p className="break-words">{selected.reason||'Không có ghi chú khi đếm.'}</p>
          {selected.status==='pending'?<form className="space-y-4" onSubmit={async e=>{
            e.preventDefault();
            const decision=e.nativeEvent.submitter?.value;
            if(!decision)return;
            if(await save('reviewCount',{id:selected.id,note:e.currentTarget.elements.note.value,decision}))setSelected(null);
          }}>
            <Input label="Giải trình của quản trị viên" name="note" required maxLength={250}/>
            <div className="flex flex-wrap gap-2"><button disabled={busy} value="reject" className={button}>Từ chối</button>
              <button disabled={busy} value="approve" className={primary}>Duyệt và điều chỉnh tồn</button></div>
          </form>:<p className="break-words">{labels[selected.status]} · {selected.reviewer} · {time(selected.reviewedAt)} — {selected.note}</p>}
        </div>
      </Dialog>}
    </Section>
    {bySession.size>0&&<Section title="Chênh lệch theo ca kiểm đếm">
      <Table title="Đối chiếu theo ca" columns={['Ca','Đã duyệt','Đang chờ','Giá trị thiếu']} rows={[...bySession.values()].map(g=>({id:g.id,cells:[g.id==='other'?'Không gắn ca':time(sessions.find(s=>s.id===g.id)?.openedAt) || g.id,g.count,g.waiting,formatVND(g.loss)]}))}/>
    </Section>}
    <Section title="Đối chiếu toàn kho · 30 ngày" action={<button className={button} aria-pressed={onlyLoss} onClick={()=>setOnlyLoss(!onlyLoss)}>{onlyLoss?'Xem tất cả':'Chỉ hiện thiếu'}</button>}>
      <p className="mb-3 text-sm text-brand-muted-fg">Giá trị thiếu {total(rows)} · Tỷ lệ tính trên tồn đầu và nhập trong kỳ. Thực dùng ước tính bằng định lượng bán và sản xuất trừ chênh lệch kiểm kê đã duyệt. Dấu — là chưa kiểm đếm.</p>
      <Table title="Kiểm soát tiêu hao" columns={['Nguyên liệu','Đầu kỳ','Nhập / làm','Theo BOM','Xuất khác','Hao hụt','Thực dùng ước tính','Cuối kỳ','Lệch','Giá trị thiếu','Tỷ lệ thiếu']} empty="Chưa có số liệu phù hợp."
        rows={rows.filter(r=>!onlyLoss||r.lossValue>0||r.delta<0).sort((a,b)=>b.lossValue-a.lossValue).map(r=>({id:r.materialId,cells:[
          r.name+' ('+r.unit+')',...[r.opening,r.incoming,r.used,r.out,r.waste,r.actualUsage,r.closing].map(n=>quantity(n)),
          r.counted?quantity(r.delta):'—',r.counted?formatVND(r.lossValue):'—',r.lossPercent==null?'—':quantity(r.lossPercent)+'%'
        ]}))}/>
    </Section>
  </>;
}

export default function Inventory() {
  const [data,setData]=useState(null);
  const [tab,setTab]=useState(0);
  const [modal,setModal]=useState(null);
  const [busy,setBusy]=useState(false);
  const [recipeSearch,setRecipeSearch]=useState('');
  const [search,setSearch]=useState('');
  const panelId=useId();
  const requestId=useRef(0);
  const load=useCallback(()=>{
    const id=++requestId.current;
    return api.get('/inventory').then(next=>{
      if(id===requestId.current)setData(next);
    }).catch(()=>{
      if(id===requestId.current)toast.error('Chưa tải được kho.');
    });
  },[]);
  useEffect(()=>{
    load();
    const timer=window.setInterval(()=>{
      if(!document.hidden)load();
    },60000);
    window.addEventListener('focus',load);
    window.addEventListener('cafe:admin-changed',load);
    return ()=>{
      clearInterval(timer);
      window.removeEventListener('focus',load);
      window.removeEventListener('cafe:admin-changed',load);
    };
  },[load]);
  async function save(action,body){
    if(busy) return;
    setBusy(true);
    try {
      await api.post('/inventory/'+action,body);
      toast.success(body.kind==='COUNT'?'Đã gửi phiếu chờ duyệt':'Đã cập nhật kho');
      setModal(null);
      await load();
      return true;
    } catch(err){toast.error(err.error||'Không lưu được phiếu.');return false;}
    finally{setBusy(false);}
  }
  if(!data) return <button className={button} onClick={load}>Tải lại kho</button>;
  const {materials,products,suppliers,recipes,movements}=data;
  const mats=lookup(materials), menu=lookup(products), vendors=lookup(suppliers);
  const dish=r=>[menu.get(r.productId)?.name||mats.get(r.materialId)?.name||'Món đã ngừng',r.variant].filter(Boolean).join(' · ');
  const materialQuery = searchText(search);
  const buy=materials.filter(m=>m.suggested>0);
  const pending = products.filter(p=>!recipes.some(r=>r.active&&r.productId===p.id&&!r.variant));
  const launch=(type,title,record={})=><button className={button} onClick={()=>setModal({type,title,...record})}>{title}</button>;
  const props={busy,save,data};
  return <div className="inventory inventory-page space-y-5 pb-20 text-brand-fg">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="flex items-center gap-2 text-2xl font-black"><Package/>Kho & định lượng</h1>
      <div className="flex flex-wrap gap-2">
        <button className={button} aria-label="Làm mới kho" onClick={load}><RefreshCw size={17}/></button>
        <Link to="?ai=1" className={button}><Sparkles size={17}/>Hỏi AI về kho</Link>
        <button className={primary} onClick={()=>setModal(materials.length?{type:'move',title:'Lập phiếu kho'}:{type:'material',title:'Thêm nguyên liệu'})}><Plus size={16}/>{materials.length?'Lập phiếu kho':'Thêm nguyên liệu'}</button>
      </div>
    </div>
    <Tabs tab={tab} onChange={setTab} panelId={panelId}/>
    <div role="tabpanel" aria-labelledby={panelId+'-'+tab} id={panelId} className="space-y-5">
      {tab===7&&<BomCosts data={data} submit={save} busy={busy} mode="cost"/>}
      {tab===8&&<BomInvoices data={data} submit={save} busy={busy}/>}
      {tab===9&&<AuditPanel {...props} launch={launch}/>}
      {tab===10&&<BomWorkspace data={data}/>}
      {data.warehouse && tab!==5 && <div className="flex flex-wrap items-center gap-2 text-sm text-brand-muted-fg" aria-label="Tình trạng dữ liệu kho">
        <span>Tự cập nhật mỗi phút · {[
          '30 ngày qua có '+data.warehouse.summary.paidOrders+' đơn đã thanh toán, '+data.warehouse.summary.estimatedOrders+' đơn ước tính giá vốn.',
          materials.length+' nguyên liệu · Mức dùng dự kiến gồm đơn cũ ước tính.',
          data.warehouse.summary.recipes+' công thức theo món đang áp dụng.',
          movements.length+' biến động thật trong 30 ngày. Đơn ước tính không ghi sổ.',
          suppliers.length+' nhà cung cấp đã lưu. Nguồn báo giá tham khảo nằm trong BOM.',
          '',
          'Dự báo gồm tiêu hao ước tính từ đơn cũ theo BOM hiện tại.',
          'Giá vốn tính theo đơn giá kho và công thức hiện hành.',
          data.invoicing.invoices.length+' hóa đơn mua hàng. Phiếu nhập kho không tự tạo công nợ.',
          'Đối chiếu chỉ sử dụng giao dịch và kiểm kê thực tế.',
          data.bom5.dishes.filter(d=>d.active).length+' món đang bán · Giá và định lượng chỉ thay đổi khi duyệt.'
        ][tab]}</span>
        <button className="font-bold underline" onClick={()=>setTab(5)}>Xem báo cáo</button>
      </div>}
      {tab===0&&<Overview {...data} openTab={setTab} pendingCount={pending.length}/>}
      {tab===1&&<Section title="Nguyên liệu" action={launch('material','Thêm nguyên liệu')}>
        <div className="mb-3 flex items-center gap-2"><Search size={17}/><input className={control} placeholder="Tìm mã, tên hoặc nhóm" value={search} onChange={e=>setSearch(e.target.value)}/></div>
        <Table title="Tồn kho" columns={['Nguyên liệu','Nhóm · Vị trí','Tồn thực','Đang giữ','Khả dụng','Giá vốn / đơn vị','Tình trạng','Thao tác']} empty="Chưa có nguyên liệu phù hợp." rows={materials.filter(m=>searchText([m.code,m.name,m.category].join(' ')).includes(materialQuery)).map(m=>({id:m.id,cells:[
          <details key={m.id}><summary className="cursor-pointer font-semibold">{m.name}<span className="block pl-4 text-xs font-normal text-brand-muted-fg">{m.code}</span></summary>
          {m.lots.filter(l=>l.qty>0).map(l=><p key={l.id}>{l.code} · {quantity(l.qty,m.unit)} · HSD {time(l.expiry,true)}</p>)}</details>,
          [m.category,m.location].filter(Boolean).join(' · '),quantity(m.stock,m.unit),quantity(m.reserved,m.unit),quantity(m.available,m.unit),unitPrice(m.cost),<MaterialStatus key="state" material={m}/>,
          <div key="edit" className="flex gap-1">{launch('material','Sửa',{row:m})}{launch('move','Lập phiếu',{material:m})}</div>
        ]}))}/>
      </Section>}
      {tab===2&&<Section title="Định lượng cho một phần" action={launch('recipe','Tạo công thức')}>
        <p className="mb-3 text-sm">Mỗi biến thể có công thức riêng. Giá vốn ước tính theo giá bình quân hiện tại. Món chưa có công thức vẫn được bán.</p>
        <input className={control+' mb-3'} type="search" placeholder="Tìm món hoặc nguyên liệu" aria-label="Tìm công thức" value={recipeSearch} onChange={e=>setRecipeSearch(e.target.value)}/>
        <RecipeTable recipes={recipes} dish={dish} search={recipeSearch} launch={launch}/>
      </Section>}
      {tab===3&&<Section title="Biến động trong 30 ngày">
        <Table title="Sổ kho" columns={['Thời điểm','Loại','Nguyên liệu / Lô','Số lượng','Đơn giá','Nhà cung cấp','Người ghi','Lý do / đơn']} empty="Chưa có phiếu." rows={movements.map(r=>({id:r.id,cells:[time(r.date),<span className="whitespace-nowrap">{kinds[r.kind]}</span>,<div>{mats.get(r.materialId)?.name}<small className="block text-xs text-brand-muted-fg">{r.lot}</small></div>,quantity(r.qty,mats.get(r.materialId)?.unit),unitPrice(r.cost),vendors.get(r.supplierId)?.name,r.actor,r.reason||r.orderId]}))}/>
      </Section>}
      {tab===4&&<Section title="Nhà cung cấp" action={launch('supplier','Thêm nhà cung cấp')}>
        <Table title="Nhà cung cấp" columns={['Tên','Điện thoại','Địa chỉ','']} empty="Chưa có nhà cung cấp." rows={suppliers.map(r=>({id:r.id,cells:[r.name,r.phone,r.address,launch('supplier','Sửa',{row:r})]}))}/>
      </Section>}
      {tab===5&&<WarehouseReport data={data}/>}
      {tab===6&&<Section title="Kế hoạch theo thứ trong tuần" action={<button disabled={!data.outlook.some(r=>r.suggested>0)} className={primary} onClick={()=>setModal({type:'receipt',title:'Nháp nhập theo thứ',rows:data.outlook.filter(r=>r.suggested>0).map(r=>({...r,id:r.materialId}))})}>Soạn nháp theo thứ</button>}>
        <p className="text-sm text-brand-muted-fg mb-4">Trung bình 4 ngày cùng thứ gần nhất, kể cả ngày không xuất. Ưu tiên đơn giá nhập gần nhất thấp nhất trong 90 ngày. Kiểm tra lại nếu chưa đủ 4 tuần dữ liệu.</p>
        <Table title="Nhu cầu theo ngày" columns={['Nguyên liệu',...(data.outlook[0]?.week||[]).map(d=>d.date.slice(5).split('-').reverse().join('/')),'Cần bổ sung','Nhà cung cấp','Dự chi']} empty="Chưa có nguyên liệu."
          rows={data.outlook.map(r=>({id:r.materialId,cells:[r.name+' ('+r.unit+')',...r.week.map(d=>quantity(d.qty)),quantity(r.suggested),r.supplier||'—',formatVND(r.unitCost*r.suggested)]}))}/>
      </Section>}
      {tab===6&&<Section title="Dự kiến cho 7 ngày tới" action={buy.length>0&&launch('receipt','Soạn phiếu nhập')}>
        <p className="mb-4 text-sm">Mức dùng bình quân 14 ngày × 7, cộng tồn tối thiểu rồi trừ lượng khả dụng. Dữ liệu ít có thể làm dự báo thấp.</p>
        <Table title="Dự báo" columns={['Nguyên liệu','Dùng / ngày','Còn đủ (ngày)','Cần bổ sung','Dự chi theo giá vốn']} empty="Chưa có nguyên liệu." rows={materials.map(m=>({id:m.id,cells:[m.name,quantity(m.dailyUse,m.unit),m.daysLeft??'—',quantity(m.suggested,m.unit),m.cost?formatVND(m.cost*m.suggested):'—']}))}/>
      </Section>}
    </div>
    {modal&&<Dialog title={modal.product?.name || modal.recipe && 'Cập nhật · '+dish(modal.recipe) || modal.row && 'Chỉnh sửa · '+modal.row.name || modal.title} busy={busy} onClose={()=>setModal(null)}>
      {modal.type==='history'&&<RecipeHistory {...props} previous={modal.previous}/>}
      {modal.type==='material'&&<ConfigureMaterial {...props} row={modal.row}/>}
      {modal.type==='supplier'&&<ConfigureSupplier {...props} row={modal.row}/>}
      {modal.type==='move'&&<Movement {...props} selection={modal}/>}
      {modal.type==='recipe'&&<RecipeEditor {...props} recipe={modal.recipe}/>}
      {modal.type==='receipt'&&<Receipt {...props} rows={modal.rows||buy}/>}
    </Dialog>}
  </div>;
}
