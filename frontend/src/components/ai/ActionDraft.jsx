import { useId, useState } from 'react';

const fieldClass = 'min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-sm font-normal text-slate-900';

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

  return (
    <form className="mt-3 w-full space-y-3 rounded-xl border border-violet-200 bg-violet-50 p-3 text-slate-900"
      aria-labelledby={titleId} onSubmit={submit}>
      <h3 id={titleId} className="break-words font-extrabold">{draft.title}</h3>
      {draft.warning && <p className="whitespace-pre-wrap break-words rounded-lg bg-amber-100 p-2 text-xs text-amber-950">{draft.warning}</p>}
      <fieldset disabled={disabled} className="min-w-0 space-y-2">
        {draft.fields.map(({ name, label, type, options, min, max, step, required = true }) => {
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
        })}
      </fieldset>
      {error && <p className="break-words text-xs font-semibold text-red-800" role="alert">{error}</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" className="min-h-11 rounded-lg px-3 text-xs font-bold text-violet-900 disabled:opacity-50"
          disabled={disabled} onClick={onCancel}>Hủy</button>
        <button type="submit" className="min-h-11 rounded-lg bg-violet-700 px-3 text-xs font-bold text-white disabled:opacity-50"
          disabled={disabled}>{saving ? 'Đang lưu…' : draft.confirmLabel || 'Xác nhận'}</button>
      </div>
    </form>
  );
}
