import { useEffect, useState } from 'react';
import api from '../../api/client';
import toast from 'react-hot-toast';
import { Banknote, CreditCard, Smartphone, Check } from 'lucide-react';

const METHOD_META = {
  CASH: { icon: Banknote, color: 'text-[#34D399]', label: 'Tiền mặt', desc: 'Nhận thanh toán bằng tiền mặt' },
  CARD: { icon: CreditCard, color: 'text-[color:var(--brand-link)]', label: 'Thẻ / điện tử', desc: 'Nhận thanh toán bằng thẻ ghi nợ, thẻ tín dụng và không tiếp xúc' },
  UPI: { icon: Smartphone, color: 'text-[#b76b43]', label: 'UPI', desc: 'Không hỗ trợ thanh toán VND' },
};

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      onClick={onChange}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`w-12 h-7 rounded-full border-2 border-slate-800 transition-colors relative ${checked ? 'bg-[#34D399]' : 'bg-slate-200'}`}
    >
      <span className={`absolute top-0.5 w-5 h-5 bg-white border-2 border-slate-800 rounded-full shadow transition-all ${checked ? 'left-[calc(100%-1.375rem)]' : 'left-0.5'}`} />
    </button>
  );
}

export default function PaymentMethods() {
  const [methods, setMethods] = useState([]);
  const [forms, setForms] = useState({});
  const [saving, setSaving] = useState({});
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const data = await api.get('/payment-methods');
      setMethods(data);
      const f = {};
      data.forEach(m => { f[m.id] = { isEnabled: m.isEnabled }; });
      setForms(f);
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const handleSave = async (method) => {
    setSaving(s => ({ ...s, [method.id]: true }));
    try {
      await api.put(`/payment-methods/${method.id}`, forms[method.id]);
      toast.success(`Đã lưu cài đặt cho ${METHOD_META[method.name]?.label.toLowerCase()}`);
      load();
    } catch { toast.error('Không thể lưu'); }
    finally { setSaving(s => ({ ...s, [method.id]: false })); }
  };

  const update = (id, key, val) => setForms(f => ({ ...f, [id]: { ...f[id], [key]: val } }));

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-500 font-semibold">Đang tải…</div>;

  return (
    <div>
      <div className="mb-6 flex items-center gap-2">
        <CreditCard size={24} className="text-[#34D399]" />
        <div>
          <h1 className="text-2xl font-black text-slate-800 font-outfit leading-none">Phương thức thanh toán</h1>
          <p className="text-slate-500 text-sm mt-1.5 font-medium">Chọn phương thức thanh toán tại quầy</p>
        </div>
      </div>

      <div className="grid gap-6">
        {methods.map(method => {
          const meta = METHOD_META[method.name] || {};
          const isAvailable = method.name !== 'UPI';
          const isEnabled = isAvailable && Boolean(forms[method.id]?.isEnabled);
          const MetaIcon = meta.icon;
          return (
            <div
              key={method.id}
              className={`bg-white border-2 rounded-2xl p-6 shadow-pop transition-all ${
                isEnabled ? 'border-slate-800' : 'border-slate-300 opacity-80'
              }`}
            >
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-4">
                  <div className={`w-14 h-14 flex items-center justify-center bg-slate-50 border-2 border-slate-800 rounded-xl shadow-pop-sm shrink-0 ${meta.color}`}>
                    {MetaIcon && <MetaIcon size={24} strokeWidth={2.5} />}
                  </div>
                  <div>
                    <h3 className="text-slate-800 font-bold font-outfit text-lg">{meta.label}</h3>
                    <p className="text-slate-500 text-sm font-medium">{meta.desc}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-slate-500 uppercase">{isEnabled ? 'Đã bật' : 'Đã tắt'}</span>
                  {isAvailable && <Toggle checked={isEnabled} label={meta.label} onChange={() => update(method.id, 'isEnabled', !isEnabled)} />}
                </div>
              </div>

              {isAvailable && <div className="flex justify-end mt-4">
                <button
                  onClick={() => handleSave(method)}
                  disabled={saving[method.id]}
                  className="bg-[#34D399] hover:bg-[#28b380] text-slate-900 border-2 border-slate-800 px-5 py-2.5 rounded-xl text-sm font-bold shadow-pop-sm hover:translate-y-[-2px] active:translate-y-[2px] transition-all disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Check size={16} strokeWidth={2.5} />
                  <span>{saving[method.id] ? 'Đang lưu…' : 'Lưu cài đặt'}</span>
                </button>
              </div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
