import { useId, useState } from 'react';
import { formatVND } from '../../utils/currency';
import { stockPlanEstimate } from './stockPlanEstimate';

const fieldClass = 'min-h-11 w-full min-w-0 rounded-lg border border-brand-border bg-brand-card px-2 text-sm font-normal text-brand-fg';
const quantityFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 6 });
const marginFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const money = value => value == null ? '—' : formatVND(value);
const quantity = (value, unit) => value == null ? '—' : `${quantityFormat.format(value)} ${unit}`;
const margin = value => value == null ? '—' : `${marginFormat.format(value)}%`;

function RecipeEstimate({ group, values }) {
  const { lines, before, after } = stockPlanEstimate(group, values);
  const metrics = [
    ['Giá vốn', money(before?.cost), money(after?.cost)],
    ['Lãi gộp ước tính', money(before?.profit), money(after?.profit)],
    ['Biên lãi gộp', margin(before?.margin), margin(after?.margin)],
  ];
  return (
    <div className="space-y-2 rounded-lg bg-brand-muted p-2 text-xs">
      <table className="w-full table-fixed">
        <caption className="pb-1 text-left font-bold">Mô phỏng cho một phần</caption>
        <thead className="text-brand-muted-fg">
          <tr>
            <th scope="col" className="w-2/5 text-left">Chỉ số</th>
            <th scope="col" className="text-right">Hiện tại</th>
            <th scope="col" className="text-right">Dự kiến</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map(([label, current, proposed]) => (
            <tr key={label}>
              <th scope="row" className="py-1 pr-1 text-left font-normal">{label}</th>
              <td className="break-words text-right tabular-nums">{current}</td>
              <td className="break-words text-right font-semibold tabular-nums">{proposed}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details>
        <summary className="min-h-8 cursor-pointer py-1 font-semibold">Lượng dùng mỗi phần</summary>
        <ul className="space-y-1">
          {lines.map((line, index) => (
            <li className="break-words" key={index}>
              {line.name} · {quantity(line.qtyBefore, line.unit)} → {quantity(line.qtyAfter, line.unit)}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

export default function ActionDraft({ draft, disabled, saving, error, onConfirm, onCancel }) {
  const titleId = useId();
  const [values, setValues] = useState(() => Object.fromEntries(draft.fields.map(field => [
    field.name, field.type === 'password' ? '' : String(field.value ?? ''),
  ])));

  function submit(event) {
    event.preventDefault();
    if (disabled) return;
    const payload = Object.fromEntries(draft.fields.flatMap(({ name, type }) => {
      const value = values[name];
      if (type !== 'number') return [[name, value]];
      return value.trim() === '' ? [] : [[name, Number(value)]];
    }));
    onConfirm({ kind: draft.kind, confirmed: true, values: payload });
  }

  function renderField({ name, label, type, options, min, max, step, required = true }) {
    const common = {
      className: fieldClass, name, required, value: values[name],
      onChange: event => {
        const value = event.currentTarget.value;
        setValues(previous => ({ ...previous, [name]: value }));
      },
    };
    return (
      <label key={name} className="block break-words text-xs font-bold">
        {label}
        {type === 'select' ? (
          <select {...common}>
            <option value="">Chọn {label.toLowerCase()}</option>
            {options?.map(option => (
              <option key={option.value} value={String(option.value)}>{option.label}</option>
            ))}
          </select>
        ) : (
          <input {...common} type={type} min={min} max={max}
            step={type === 'number' ? step ?? 'any' : undefined}
            autoComplete={type === 'password' ? 'new-password' : undefined} />
        )}
      </label>
    );
  }

  const groups = draft.groups ?? [];
  const fieldsByName = new Map(draft.fields.map(field => [field.name, field]));
  const groupedNames = new Set(groups.flatMap(group => group.fieldNames));

  return (
    <form className="mt-3 w-full space-y-3 rounded-xl border border-brand-border bg-brand-card p-3 text-brand-fg"
      aria-labelledby={titleId} onSubmit={submit}>
      <h3 id={titleId} className="break-words font-extrabold">{draft.title}</h3>
      {draft.warning && <p className="whitespace-pre-wrap break-words rounded-lg bg-amber-100 p-2 text-xs text-amber-950">{draft.warning}</p>}
      <fieldset disabled={disabled} className="min-w-0 space-y-2">
        {groups.map((group, index) => (
          <section key={index} className="space-y-2 rounded-xl border border-brand-border p-2">
            <h4 className="break-words text-sm font-bold">{group.title}</h4>
            {group.details?.map((detail, i) => (
              <p key={i} className="break-words text-xs text-brand-muted-fg">{detail}</p>
            ))}
            {group.fieldNames.map(name => fieldsByName.get(name)).filter(Boolean).map(renderField)}
            {group.lines?.length > 0 && <RecipeEstimate group={group} values={values} />}
          </section>
        ))}
        {draft.fields.filter(field => !groupedNames.has(field.name)).map(renderField)}
      </fieldset>
      {error && <p className="break-words text-xs font-semibold text-red-800" role="alert">{error}</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" className="min-h-11 rounded-lg px-3 text-xs font-bold text-brand-fg disabled:opacity-50"
          disabled={disabled} onClick={onCancel}>Hủy</button>
        <button type="submit" className="min-h-11 rounded-lg bg-brand-accent px-3 text-xs font-bold text-white disabled:opacity-50"
          disabled={disabled}>{saving ? 'Đang lưu…' : draft.confirmLabel || 'Xác nhận'}</button>
      </div>
    </form>
  );
}
