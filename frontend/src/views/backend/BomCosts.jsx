import { useState } from 'react';
import { formatVND as money } from '../../utils/currency';

const panel = 'min-w-0 rounded-2xl border border-brand-border bg-brand-card p-4 sm:p-5';
const field = 'min-h-11 w-full min-w-0 rounded-xl border border-brand-border bg-brand-card px-3 py-2 text-brand-fg';
const button = 'min-h-11 rounded-xl bg-brand-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50';
const secondary = 'min-h-11 rounded-xl border border-brand-border px-3 py-2 text-sm font-semibold hover:bg-brand-tint';
const fmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 });
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const qty = value => value == null ? '—' : fmt.format(value);
const percent = value => value == null ? '—' : qty(value) + '%';
const signedMoney = value => (value > 0 ? '+' : value < 0 ? '−' : '') + money(Math.abs(value));

function Section({ title, children }) {
  return <section className={panel}><h2 className="mb-4 font-outfit text-lg font-bold">{title}</h2>{children}</section>;
}

function Control({ label, children }) {
  return <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold"><span>{label}</span>{children}</label>;
}

function Grid({ title, headings, rows }) {
  if (!rows.length) return <p className="py-4 text-sm text-brand-muted-fg">Chưa có dữ liệu để hiển thị.</p>;
  return <div className="overflow-x-auto rounded-xl border border-brand-border" tabIndex={0} role="region" aria-label={title}>
    <table className="w-full border-collapse text-left text-sm">
      <caption className="sr-only">{title}</caption>
      <thead className="bg-brand-muted text-brand-muted-fg"><tr>
        {headings.map(name => <th scope="col" className="whitespace-nowrap px-3 py-2" key={name}>{name}</th>)}
      </tr></thead>
      <tbody className="divide-y divide-brand-border">{rows.map(({ id, cells }) => <tr key={id} className="hover:bg-brand-tint">
        {cells.map((cell, i) => <td className="px-3 py-2 align-middle" key={i}>{cell ?? '—'}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

function MaterialOptions({ rows }) {
  return rows.map(row => <option key={row.materialId} value={row.materialId}>{row.name} · {row.unit}</option>);
}

function PriceHistory({ history, days, asOf }) {
  const cutoff = asOf - days * 86400000;
  const points = history.points.filter(p => Date.parse(p.date) >= cutoff);
  const daily = new Map();
  for (const p of points) {
    const day = date.format(new Date(p.date));
    if (!daily.has(day)) daily.set(day, p.cost);
  }
  const bars = [...daily].reverse();
  const max = Math.max(1, ...daily.values());
  const unitCost = n => qty(n) + ' ₫/' + history.unit;
  return <div className="space-y-4">
    {bars.length > 0 && <div className="overflow-x-auto rounded-xl border border-brand-border p-3" tabIndex={0} role="region" aria-label="Biểu đồ đơn giá theo ngày">
      <div className="flex min-w-max items-end gap-2" aria-hidden="true">{bars.map(([day, cost]) => <div key={day} title={day + ' · ' + unitCost(cost)} className="flex w-20 flex-col items-center text-xs">
        <div className="flex h-24 w-full items-end justify-center"><div className="w-7 rounded-t-sm bg-brand-accent" style={{ height: Math.max(2, 100 * cost / max) + '%' }} /></div>
        <time className="mt-2 tabular-nums text-brand-muted-fg">{day}</time>
      </div>)}</div>
    </div>}
    <Grid title="Giá nhập theo nhà cung cấp" headings={['Nhà cung cấp', 'Giá nhập gần nhất', 'Ngày nhập']}
      rows={history.suppliers.map(p => ({ id: p.supplierId, cells: [p.name, unitCost(p.cost), date.format(new Date(p.date))] }))}/>
    <details className="rounded-xl border border-brand-border p-3">
      <summary className="cursor-pointer font-semibold">Lịch sử nhập trong {days} ngày · {points.length} lần</summary>
      <div className="mt-3"><Grid title="Lịch sử nhập" headings={['Ngày nhập', 'Số lượng', 'Đơn giá']}
        rows={points.map((p, i) => ({ id: p.date + i, cells: [date.format(new Date(p.date)), qty(p.qty) + ' ' + history.unit, unitCost(p.cost)] }))}/></div>
    </details>
  </div>;
}

function TargetForm({ dish, submit }) {
  const [saving, setSaving] = useState(false);
  async function save(event) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('percent');
    setSaving(true);
    try { await submit('target', { recipeId: dish.recipeId, percent: value === '' ? null : Number(value) }); }
    finally { setSaving(false); }
  }
  return <form onSubmit={save} className="flex min-w-36 items-center gap-2">
    <input key={dish.targetPercent ?? 'unset'} name="percent" type="number" min=".01" max="100" step=".01" defaultValue={dish.targetPercent ?? ''}
      aria-label={'Tỷ lệ giá vốn mục tiêu cho ' + dish.name} placeholder="%" className={field}/>
    <button disabled={saving} className={secondary}>Lưu</button>
  </form>;
}

function menuImpact(costing, materialId, change) {
  const values = new Map();
  function costDelta(id) {
    if (values.has(id)) return values.get(id);
    const input = costing.tree[id];
    if (!input?.complete) return 0;
    const delta = id === materialId ? input.productionCost * change / 100
      : input.lines.reduce((sum, line) => sum + line.qty * costDelta(line.materialId), 0);
    values.set(id, delta);
    return delta;
  }
  return costing.dishes.filter(d => d.productionCost != null).map(dish => {
    const delta = dish.inputs.reduce((sum, line) => sum + line.qty * costDelta(line.materialId), 0);
    return { ...dish, delta, after: dish.productionCost + delta, impact: delta * dish.soldQty };
  }).filter(d => Math.abs(d.delta) >= .000001).sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
}

function CostView({ costing, submit }) {
  const [materialId, setMaterialId] = useState('');
  const [days, setDays] = useState(30);
  const [change, setChange] = useState('');
  const selected = costing.priceHistory.find(row => row.materialId === materialId) || costing.priceHistory[0];
  const drift = costing.priceHistory.filter(m => m.changePercent != null)
    .sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent));
  const validChange = change.trim() !== '' && Number(change) >= -100 && Number(change) <= 1000;
  const scenarios = selected && validChange ? menuImpact(costing, selected.materialId, Number(change)) : [];
  return <>
    <Section title="Biến động giá nhập">
      <Grid title="Biến động giữa hai lần nhập gần nhất" headings={['Nguyên liệu', 'Giá trước', 'Giá mới', 'Chênh lệch']}
        rows={drift.map(row => ({ id: row.materialId, cells: [
          <button type="button" className="font-semibold underline-offset-2 hover:underline" onClick={() => setMaterialId(row.materialId)}>{row.name}</button>,
          qty(row.points[1].cost) + ' ₫/' + row.unit, qty(row.points[0].cost) + ' ₫/' + row.unit,
          <span className={row.changePercent > 0 ? 'font-bold text-rose-600 dark:text-rose-400' : 'font-semibold'}>{row.changePercent > 0 ? '+' : ''}{percent(row.changePercent)}</span>,
        ] }))}/>
      {selected && <div className="mt-5 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Control label="Nguyên liệu"><select className={field} value={selected.materialId} onChange={e => setMaterialId(e.target.value)}><MaterialOptions rows={costing.priceHistory}/></select></Control>
          <Control label="Khoảng thời gian"><select className={field} value={days} onChange={e => setDays(Number(e.target.value))}>{[7, 30, 90].map(day => <option key={day} value={day}>{day} ngày</option>)}</select></Control>
        </div>
        <PriceHistory history={selected} days={days} asOf={costing.asOf}/>
      </div>}
    </Section>
    <Section title="Mục tiêu giá vốn">
      <p className="mb-3 text-sm text-brand-muted-fg">So sánh giá vốn bình quân hiện tại với giá bán niêm yết. Để trống mục tiêu nếu chưa áp dụng.</p>
      <Grid title="Tỷ lệ giá vốn theo món" headings={['Món', 'Giá bán', 'Giá vốn', 'Tỷ lệ giá vốn', 'Mục tiêu (%)', 'Giá đạt mục tiêu']}
        rows={costing.dishes.map(d => ({ id: d.recipeId, cells: [
          d.name + (d.variant ? ' · ' + d.variant : ''), money(d.price), money(d.currentCost),
          <span className={d.overTarget ? 'font-bold text-rose-600 dark:text-rose-400' : ''}>{percent(d.costPercent)}{d.overTarget ? ' · Vượt mục tiêu' : ''}</span>,
          <TargetForm dish={d} submit={submit}/>, d.suggestedPrice == null ? null : money(d.suggestedPrice),
        ] }))}/>
    </Section>
    {selected && <Section title="Mô phỏng giá nguyên liệu">
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Control label="Nguyên liệu"><select className={field} value={selected.materialId} onChange={e => setMaterialId(e.target.value)}><MaterialOptions rows={costing.priceHistory}/></select></Control>
        <Control label="Mức thay đổi đơn giá (%)"><input className={field} type="number" min="-100" max="1000" step="any" value={change} onChange={e => setChange(e.target.value)} placeholder="Ví dụ 15"/></Control>
      </div>
      <p className="mb-3 text-sm text-brand-muted-fg">Giá vốn dự kiến theo cây công thức. Ảnh hưởng dùng số phần đã bán có ghi giá vốn trong 30 ngày và giả định giá bán giữ nguyên.</p>
      {!validChange && change !== '' && <p className="mb-2 text-sm" role="status">Nhập mức thay đổi từ −100% đến 1.000%.</p>}
      {validChange && <><p className="mb-3 font-semibold">Tác động ước tính lên lãi gộp · {signedMoney(-scenarios.reduce((sum, row) => sum + row.impact, 0))}</p>
        <Grid title="Ảnh hưởng theo món" headings={['Món', 'Giá vốn hiện tại theo công thức', 'Giá vốn dự kiến', 'Chênh theo phần', 'Phần đã bán', 'Tác động lãi gộp']}
          rows={scenarios.map(d => ({ id: d.recipeId, cells: [d.name + (d.variant ? ' · ' + d.variant : ''), money(d.productionCost), money(d.after),
            signedMoney(d.delta), qty(d.soldQty), signedMoney(-d.impact)] }))}/></>}
    </Section>}
  </>;
}

function MaterialTree({ tree, lines, depth = 0, parents = [] }) {
  if (depth >= 12) return <p className="text-sm text-brand-muted-fg">Còn các cấp công thức bên dưới.</p>;
  return <ul className="space-y-2 border-l border-brand-border pl-3">
    {lines.map(line => {
      const item = tree[line.materialId];
      if (!item || parents.includes(line.materialId)) return <li key={line.materialId}>Không thể mở rộng thành phần.</li>;
      const label = item.name + ' · ' + qty(line.qty) + ' ' + item.unit;
      return <li key={item.materialId} className="min-w-0 break-words text-sm">
        {item.lines.length ? <details className="space-y-2">
          <summary className="cursor-pointer font-semibold">{label} / đơn vị đầu ra</summary>
          <MaterialTree tree={tree} lines={item.lines} depth={depth + 1} parents={[...parents, item.materialId]}/>
        </details> : <span>{label}{item.allergens.length > 0 ? ' · ' + item.allergens.join(', ') : ''}</span>}
      </li>;
    })}
  </ul>;
}

function BatchForm({ recipe, costing, submit }) {
  const [saving, setSaving] = useState(false);
  const [batchYield, setYield] = useState(String(recipe.batchYield));
  const [loss, setLoss] = useState(String(recipe.lossPercent));
  const [lines, setLines] = useState(() => recipe.lines.map(line => ({
    materialId: line.materialId, qty: String(Number((line.qty * recipe.netYield).toFixed(6))),
  })));
  const options = costing.priceHistory.filter(m => m.materialId !== recipe.materialId);
  const nextMaterial = options.find(m => !lines.some(line => line.materialId === m.materialId));
  const net = Number(batchYield) * (1 - Number(loss) / 100);
  function update(i, patch) {
    setLines(prior => prior.map((row, j) => j === i ? { ...row, ...patch } : row));
  }
  async function save(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await submit('recipe', { materialId: recipe.materialId, batchYield: Number(batchYield),
        lossPercent: Number(loss), lines: lines.map(line => ({ ...line, qty: Number(line.qty) })) });
    } finally { setSaving(false); }
  }
  return <form className="space-y-3" onSubmit={save}>
    <div className="grid gap-3 sm:grid-cols-2">
      <Control label={'Sản lượng trước hao hụt (' + recipe.unit + ')'}><input className={field} value={batchYield} onChange={e => setYield(e.target.value)} type="number" min=".000001" max="1000000000000" step="any" required/></Control>
      <Control label="Hao hụt tiêu chuẩn (%)"><input className={field} value={loss} onChange={e => setLoss(e.target.value)} type="number" min="0" max="99.999999" step="any" required/></Control>
    </div>
    <p className="text-sm">Sản lượng thực thu dự kiến · {qty(net)} {recipe.unit}</p>
    {lines.map((line, i) => <div className="grid items-end gap-2 sm:grid-cols-[2fr_1fr_auto]" key={i}>
      <Control label="Thành phần"><select className={field} value={line.materialId} onChange={e => update(i, { materialId: e.target.value })}>
        <MaterialOptions rows={options.filter(m => m.materialId === line.materialId || !lines.some(r => r.materialId === m.materialId))}/>
      </select></Control>
      <Control label="Lượng dùng mỗi mẻ"><input className={field} type="number" step="any" min=".000001" value={line.qty} onChange={e => update(i, { qty: e.target.value })} required/></Control>
      <button type="button" className={secondary} disabled={lines.length < 2} onClick={() => setLines(prior => prior.filter((_, j) => i !== j))} aria-label={'Bỏ dòng nguyên liệu ' + (i + 1)}>Bỏ dòng</button>
    </div>)}
    <div className="flex flex-wrap gap-2">
      {nextMaterial && lines.length < 100 && <button type="button" className={secondary} onClick={() => setLines(prior => [...prior, { materialId: nextMaterial.materialId, qty: '' }])}>Thêm thành phần</button>}
      <button className={button} disabled={saving || !lines.length || !(net >= .000001)}>Lưu định lượng theo mẻ</button>
    </div>
  </form>;
}

function ProductionOrder({ recipe, submit }) {
  const [saving, setSaving] = useState(false);
  const [count, setCount] = useState(String(Math.min(recipe.maxBatches, recipe.batches) || (recipe.maxBatches > 0 ? 1 : '')));
  const quantity = Number(count) * recipe.netYield;
  async function confirm(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await submit('move', { kind: 'MAKE', materialId: recipe.materialId, qty: +quantity.toFixed(6),
        reason: 'Sản xuất ' + count + ' mẻ theo kế hoạch' });
    } finally { setSaving(false); }
  }
  return <form onSubmit={confirm} className="flex flex-wrap items-end gap-3">
    <Control label="Số mẻ thực hiện"><input className={field} type="number" min="1" max={recipe.maxBatches} step="1" value={count} onChange={e => setCount(e.target.value)} required/></Control>
    <button className={button} disabled={saving || !Number.isInteger(Number(count)) || Number(count) < 1 || Number(count) > recipe.maxBatches}>
      Sản xuất {qty(quantity)} {recipe.unit}
    </button>
  </form>;
}

function Allergens({ costing, submit }) {
  const [materialId, setMaterialId] = useState('');
  const [saving, setSaving] = useState(false);
  const selected = costing.priceHistory.find(row => row.materialId === materialId) || costing.priceHistory[0];
  if (!selected) return null;
  async function save(event) {
    event.preventDefault();
    const allergens = new FormData(event.currentTarget).get('allergens');
    setSaving(true);
    try { await submit('allergens', { materialId: selected.materialId, allergens }); }
    finally { setSaving(false); }
  }
  return <Section title="Thông tin dị ứng">
    <form onSubmit={save} className="mb-4 grid items-end gap-3 sm:grid-cols-[1fr_1.5fr_auto]">
      <Control label="Nguyên liệu"><select className={field} disabled={saving} value={selected.materialId} onChange={e => setMaterialId(e.target.value)}><MaterialOptions rows={costing.priceHistory}/></select></Control>
      <Control label="Thành phần đã xác minh (cách nhau bằng dấu phẩy)"><input className={field} name="allergens" key={selected.materialId} defaultValue={selected.allergens || ''} maxLength={300} /></Control>
      <button className={button} disabled={saving}>Lưu thành phần</button>
    </form>
    <Grid title="Thông tin dị ứng theo công thức" headings={['Món', 'Thành phần đã ghi nhận']}
      rows={costing.dishes.map(d => ({ id: d.recipeId, cells: [
        d.name + (d.variant ? ' · ' + d.variant : ''), d.allergens.join(', ') || 'Chưa có thông tin',
      ] }))}/>
    <p className="mt-3 text-sm text-brand-muted-fg">Đối chiếu nhãn nguyên liệu và nguy cơ tiếp xúc chéo trước khi tư vấn khách.</p>
  </Section>;
}

function ProductionView({ costing, submit }) {
  const [prep, setPrep] = useState('');
  const [dish, setDish] = useState('');
  const recipe = costing.production.find(row => row.recipeId === prep) || costing.production[0];
  const selectedDish = costing.dishes.find(row => row.recipeId === dish) || costing.dishes[0];
  return <>
    <Section title="Kế hoạch sản xuất bán thành phẩm">
      <p className="mb-3 text-sm text-brand-muted-fg">Đề xuất theo nhu cầu 7 ngày của từng bán thành phẩm. Những mẻ dùng chung nguyên liệu cần được cân đối trước khi thực hiện.</p>
      <Grid title="Kế hoạch sản xuất" headings={['Bán thành phẩm', 'Thực thu mỗi mẻ', 'Mẻ cần làm', 'Mẻ có thể làm', 'Lượng dự kiến']}
        rows={costing.production.map(p => ({ id: p.recipeId, cells: [p.name, qty(p.netYield) + ' ' + p.unit,
          qty(p.batches), qty(p.maxBatches), qty(p.plannedQty) + ' ' + p.unit] }))}/>
      {recipe && <div className="mt-4 space-y-4">
        <Control label="Chọn bán thành phẩm"><select className={field} value={recipe.recipeId} onChange={e => setPrep(e.target.value)}>
          {costing.production.map(p => <option key={p.recipeId} value={p.recipeId}>{p.name}</option>)}
        </select></Control>
        <BatchForm key={recipe.recipeId} recipe={recipe} costing={costing} submit={submit}/>
        <ProductionOrder key={recipe.recipeId + '|' + recipe.netYield + '|' + recipe.maxBatches} recipe={recipe} submit={submit}/>
      </div>}
    </Section>
    {selectedDish && <Section title="Cây công thức và truy vết">
      <div className="mb-3"><Control label="Món cần kiểm tra"><select className={field} value={selectedDish.recipeId} onChange={e => setDish(e.target.value)}>
        {costing.dishes.map(d => <option key={d.recipeId} value={d.recipeId}>{d.name}{d.variant && ' · ' + d.variant}</option>)}
      </select></Control></div>
      <p className="mb-3 text-sm font-semibold">Giá vốn dự kiến toàn bộ công thức · {selectedDish.productionCost == null ? 'Thiếu dữ liệu' : money(selectedDish.productionCost)} / phần</p>
      <MaterialTree tree={costing.tree} lines={selectedDish.inputs}/>
    </Section>}
    <Allergens costing={costing} submit={submit}/>
  </>;
}

export default function BomCosts({ data, submit, mode }) {
  if (!data.costing) return null;
  const View = mode === 'production' ? ProductionView : CostView;
  return <div className="grid min-w-0 gap-4"><View costing={data.costing} submit={submit}/></div>;
}

