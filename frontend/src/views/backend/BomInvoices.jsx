import { useState } from 'react';
import { Download, FileText, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { formatVND } from '../../utils/currency';

const card = 'rounded-2xl border border-brand-border bg-brand-card p-4 sm:p-5';
const input = 'min-h-11 w-full rounded-xl border border-brand-border bg-brand-card px-3 py-2 text-brand-fg';
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-brand-border bg-brand-card px-3 py-2 font-semibold hover:bg-brand-tint disabled:opacity-50';
const primary = 'min-h-11 rounded-xl bg-brand-accent px-4 py-2 font-bold text-white disabled:opacity-50';
const qtyFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 6 });
const newPaymentId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(36)).join('-');
const localDate = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);

function Field({ label, children }) {
  return <label className="block min-w-0 space-y-1 text-sm">
    <span className="font-semibold">{label}</span>
    {children}
  </label>;
}

function readAttachment(file) {
  if (!file?.size) return Promise.resolve(undefined);
  if (file.size > 2 * 1024 * 1024) throw new Error('Tệp đính kèm vượt 2 MB.');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không đọc được tệp đính kèm.'));
    reader.onload = () => resolve({ name: file.name, mime: file.type, base64: String(reader.result).split(',')[1] });
    reader.readAsDataURL(file);
  });
}

function CreateInvoice({ data, receipts, materials, onClose, submit, busy }) {
  const [supplierId, setSupplierId] = useState('');
  const [lines, setLines] = useState([]);
  const [extra, setExtra] = useState('0');
  const [loadingFile, setLoadingFile] = useState(false);
  const matches = receipts.filter(receipt => receipt.supplierId === supplierId);
  const total = lines.reduce((sum, line) => sum + Math.round(Number(line.qty) * Number(line.unitCost)), Number(extra));

  function toggle(receipt) {
    setLines(prev => prev.some(line => line.receiptId === receipt.id)
      ? prev.filter(line => line.receiptId !== receipt.id)
      : [...prev, { receiptId: receipt.id, qty: String(receipt.qty), unitCost: String(receipt.cost) }]);
  }

  function change(receiptId, key, value) {
    setLines(prev => prev.map(line => line.receiptId === receiptId ? { ...line, [key]: value } : line));
  }

  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setLoadingFile(true);
    try {
      const file = await readAttachment(form.get('attachment'));
      const payload = Object.fromEntries(form.entries());
      delete payload.attachment;
      const ok = await submit('invoiceCreate', { ...payload, supplierId, lines, extra, file });
      if (ok) onClose();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoadingFile(false);
    }
  }

  return <form className={card + ' space-y-4'} onSubmit={save}>
    <h3 className="text-lg font-bold">Thêm hóa đơn mua hàng</h3>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Nhà cung cấp"><select required className={input} value={supplierId} onChange={event => {
        setSupplierId(event.target.value);
        setLines([]);
      }}>
        <option value="">Chọn nhà cung cấp</option>
        {data.suppliers.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
      </select></Field>
      <Field label="Số hóa đơn"><input required name="number" className={input} maxLength={80} /></Field>
      <Field label="Ngày lập"><input required name="issuedOn" type="date" defaultValue={localDate()} max={localDate()} className={input} /></Field>
      <Field label="Hạn thanh toán"><input required name="dueOn" type="date" defaultValue={localDate()} className={input} /></Field>
    </div>
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-bold">Dòng phiếu nhập cần đối chiếu</legend>
      {!matches.length && <p className="text-sm">{supplierId ? 'Chưa có dòng phiếu nhập chưa liên kết. Hãy ghi nhận hàng nhận trong Sổ kho.' : 'Chọn nhà cung cấp để xem các phiếu nhập.'}</p>}
      <div className="max-h-72 space-y-2 overflow-y-auto">
        {matches.map(receipt => {
          const line = lines.find(entry => entry.receiptId === receipt.id);
          const material = materials.get(receipt.materialId);
          return <div key={receipt.id} className="rounded-xl border border-brand-border p-3">
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" checked={Boolean(line)} onChange={() => toggle(receipt)} />
              <span><strong>{material?.name || 'Nguyên liệu'}</strong> · {qtyFormat.format(receipt.qty)} {material?.unit} · {qtyFormat.format(receipt.cost)} ₫/{material?.unit} · Lô {receipt.lot} · {new Date(receipt.date).toLocaleDateString('vi-VN')}</span>
            </label>
            {line && <div className="grid gap-3 sm:grid-cols-2">
              <Field label={'Số lượng trên hóa đơn (' + (material?.unit || '') + ')'}>
                <input required className={input} type="number" min="0.000001" step="any" value={line.qty} onChange={event => change(receipt.id, 'qty', event.target.value)} />
              </Field>
              <Field label={'Đơn giá trên hóa đơn (₫/' + (material?.unit || '') + ')'}>
                <input required className={input} type="number" min="0" step="any" value={line.unitCost} onChange={event => change(receipt.id, 'unitCost', event.target.value)} />
              </Field>
            </div>}
          </div>;
        })}
      </div>
    </fieldset>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Thuế và phí cộng thêm (₫)"><input required type="number" min="0" step="1" className={input} value={extra} onChange={event => setExtra(event.target.value)} /></Field>
      <Field label="Tệp đính kèm PNG, JPEG hoặc PDF · tối đa 2 MB"><input type="file" accept="image/png,image/jpeg,application/pdf" className={input} name="attachment" /></Field>
      <Field label="Ghi chú"><textarea className={input} name="note" maxLength={1000} rows={2} /></Field>
      <Field label="Văn bản hóa đơn đã trích xuất (tùy chọn)"><textarea className={input} name="extractedText" maxLength={5000} rows={2} /></Field>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <strong>Tổng hóa đơn {formatVND(total)}</strong>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={onClose} disabled={busy || loadingFile}>Đóng</button>
        <button className={primary} disabled={!lines.length || busy || loadingFile}>Lưu hóa đơn</button>
      </div>
    </div>
  </form>;
}

async function download(invoice) {
  try {
    const blob = await api.get('/inventory/invoice-file/' + encodeURIComponent(invoice.id), { responseType: 'blob' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = invoice.fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    toast.error('Không tải được tệp đính kèm.');
  }
}

function InvoiceDetails({ invoice, supplier, materials, busy, submit }) {
  const [paymentId, setPaymentId] = useState(newPaymentId);
  const [discard, setDiscard] = useState(false);
  const pending = invoice.status === 'PENDING';
  const variance = invoice.lines.some(line => line.qty !== line.receivedQty || line.unitCost !== line.receivedUnitCost);
  const status = pending ? 'Chờ đối soát' : !invoice.balance ? 'Đã thanh toán' : invoice.overdue ? 'Quá hạn' : 'Còn công nợ';

  async function save(event, action) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    if (await submit(action, { ...values, id: invoice.id, paymentId })) {
      form.reset();
      setPaymentId(newPaymentId());
    }
  }

  return <details className={card}>
    <summary className="min-h-11 cursor-pointer">
      <span className="inline-flex flex-wrap items-center gap-x-4 gap-y-1 align-middle">
        <strong>{invoice.number}</strong><span>{supplier}</span>
        <span className="text-sm">{status} · Hạn {invoice.dueOn.split('-').reverse().join('/')}</span>
        <strong>{formatVND(invoice.total)}</strong>
      </span>
    </summary>
    <div className="mt-3 space-y-4 border-t border-brand-border pt-4">
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-left text-sm [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2">
          <thead className="bg-brand-tint"><tr><th>Nguyên liệu</th><th>Số lượng nhận / hóa đơn</th><th>Đơn giá nhập / hóa đơn</th><th>Tiền hóa đơn</th></tr></thead>
          <tbody>{invoice.lines.map(line => <tr key={line.receiptId} className="border-b border-brand-border">
            <td>{materials.get(line.materialId)?.name || 'Nguyên liệu'}</td>
            <td>{qtyFormat.format(line.receivedQty)} / {qtyFormat.format(line.qty)} {line.unit}</td>
            <td>{qtyFormat.format(line.receivedUnitCost)} / {qtyFormat.format(line.unitCost)} ₫</td>
            <td>{formatVND(line.amount)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {invoice.fileName && <button type="button" className={button} onClick={() => download(invoice)}><Download size={16} /> Tải tệp đính kèm</button>}
      {invoice.extra > 0 && <p className="text-sm">Thuế và phí {formatVND(invoice.extra)}</p>}
      {invoice.note && <p className="whitespace-pre-wrap break-words text-sm">{invoice.note}</p>}
      {pending && <form className="flex flex-wrap items-end gap-3" onSubmit={event => save(event, 'invoiceReconcile')}>
        <Field label={variance ? 'Lý do xác nhận chênh lệch' : 'Ghi chú đối soát'}>
          <input name="note" maxLength={1000} className={input} required={variance} />
        </Field>
        <button className={primary} disabled={busy}>Xác nhận đối soát</button>
      </form>}
      {pending && <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={discard} onChange={event => setDiscard(event.target.checked)} /> Bỏ hóa đơn chờ đối soát</label>
        {discard && <button type="button" className={button} disabled={busy} onClick={() => submit('invoiceRemove', { id: invoice.id })}>Xác nhận bỏ</button>}
      </div>}
      {!pending && <>
        <strong>Còn phải trả {formatVND(invoice.balance)}</strong>
        {invoice.reconciled?.note && <p className="break-words text-sm">Ghi chú đối soát · {invoice.reconciled.note}</p>}
        {invoice.balance > 0 && <form className="flex flex-wrap items-end gap-3" onSubmit={event => save(event, 'invoicePay')}>
          <Field label="Số tiền đã trả (₫)"><input required name="amount" type="number" min="1" max={invoice.balance} step="1" className={input} /></Field>
          <Field label="Nội dung thanh toán"><input name="note" className={input} maxLength={300} /></Field>
          <button className={primary} disabled={busy}>Ghi thanh toán</button>
        </form>}
        {invoice.payments.length > 0 && <ul className="space-y-1 text-sm" aria-label="Lịch sử thanh toán">{invoice.payments.map(payment =>
          <li key={payment.id}>{formatVND(payment.amount)} · {new Date(payment.at).toLocaleString('vi-VN')} · {payment.by}{payment.note ? ' · ' + payment.note : ''}</li>)}
        </ul>}
      </>}
    </div>
  </details>;
}

export default function BomInvoices({ data, submit, busy: parentBusy }) {
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState(false);
  const { invoices = [], balances = [], receipts = [] } = data.invoicing || {};
  const materials = new Map(data.materials.map(row => [row.id, row]));
  const suppliers = new Map(data.suppliers.map(row => [row.id, row.name]));
  const busy = pending || parentBusy;
  const debt = balances.reduce((sum, row) => sum + row.balance, 0);
  const overdue = balances.reduce((sum, row) => sum + row.overdue, 0);
  const [month,setMonth] = useState('');
  const purchases = new Map();
  for (const bill of invoices) {
    if (bill.status !== 'RECONCILED' || !bill.issuedOn.startsWith(month)) continue;
    const row = purchases.get(bill.supplierId) || { goods:0, extra:0, paid:0, total:0 };
    row.goods += bill.total - bill.extra;
    row.extra += bill.extra;
    row.paid += bill.total - bill.balance;
    row.total += bill.total;
    purchases.set(bill.supplierId,row);
  }

  async function save(action, payload) {
    setPending(true);
    try {
      return await submit(action, payload);
    } finally {
      setPending(false);
    }
  }

  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-3">
      <div className={card}><p className="text-sm">Công nợ đã đối soát</p><strong className="text-xl">{formatVND(debt)}</strong></div>
      <div className={card}><p className="text-sm">Công nợ quá hạn</p><strong className="text-xl">{formatVND(overdue)}</strong></div>
      <div className={card}><p className="text-sm">Hóa đơn chờ đối soát</p><strong className="text-xl">{invoices.filter(invoice => invoice.status === 'PENDING').length}</strong></div>
    </div>
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-bold">Chi phí mua nguyên liệu</h3>
        <label className="flex flex-wrap items-center gap-2 text-sm">Tháng lập hóa đơn
          <input type="month" value={month} className={input} onChange={e=>setMonth(e.target.value)}/>
        </label>
        {month&&<button className={button} onClick={()=>setMonth('')}>Tất cả tháng</button>}
      </div>
      <p className="my-3 text-sm text-brand-muted-fg">Tổng đã đối soát gồm thuế và phí · <strong>{formatVND([...purchases.values()].reduce((sum,r)=>sum+r.total,0))}</strong></p>
      {purchases.size>0?<div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Chi phí theo nhà cung cấp">
        <table className="w-full whitespace-nowrap text-right text-sm tabular-nums [&_td]:p-3 [&_th]:p-3">
          <thead className="bg-brand-tint"><tr><th className="text-left">Nhà cung cấp</th><th>Tiền hàng</th><th>Thuế và phí</th><th>Tổng mua</th><th>Đã trả</th></tr></thead>
          <tbody>{[...purchases].map(([id,row])=><tr key={id} className="border-b border-brand-border"><td className="text-left">{suppliers.get(id)}</td>
            {[row.goods,row.extra,row.total,row.paid].map((value,index)=><td key={index}>{formatVND(value)}</td>)}</tr>)}</tbody>
        </table>
      </div>:<p className="text-sm">Chưa có hóa đơn đã đối soát trong kỳ này.</p>}
    </section>
    {balances.length > 0 && <section className={card}>
      <h3 className="mb-2 font-bold">Công nợ theo nhà cung cấp</h3>
      <ul className="divide-y divide-brand-border">{balances.map(row => <li key={row.supplierId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
        <span>{suppliers.get(row.supplierId) || 'Nhà cung cấp'}</span>
        <strong>{formatVND(row.balance)}{row.overdue > 0 ? ' · Quá hạn ' + formatVND(row.overdue) : ''}</strong>
      </li>)}</ul>
    </section>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-lg font-bold"><FileText size={20} /> Hóa đơn nhà cung cấp</h2>
      {!creating && <button type="button" className={button} onClick={() => setCreating(true)}><Plus size={16} /> Thêm hóa đơn</button>}
    </div>
    {creating && <CreateInvoice data={data} receipts={receipts} materials={materials} onClose={() => setCreating(false)} submit={save} busy={busy} />}
    {!invoices.length && !creating && <p className={card + ' text-sm'}>Chưa có hóa đơn. Thêm hóa đơn để đối chiếu với phiếu nhập đã ghi trong sổ kho.</p>}
    {invoices.map(invoice => <InvoiceDetails key={invoice.id} invoice={invoice} supplier={suppliers.get(invoice.supplierId)}
      materials={materials} busy={busy} submit={save} />)}
  </div>;
}
