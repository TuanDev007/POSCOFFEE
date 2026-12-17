import ProductImageField from '../../components/ui/ProductImageField';
import { useEffect, useRef, useState } from 'react';
import api from '../../api/client';
import ProductPhoto from '../../components/ui/ProductPhoto';
import { formatVND } from '../../utils/currency.js';
import toast from 'react-hot-toast';
import { UtensilsCrossed, Edit3, Trash2, X, Plus, Search } from 'lucide-react';

const UNITS = ['cái', 'tách', 'ly', 'đĩa', 'tô', 'chai', 'lát', 'miếng', 'viên', 'phần', 'suất nhỏ', 'kg', 'g', 'ml', 'l'];

function searchText(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
}

function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 bg-[#1c120c]/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white border-2 border-slate-800 rounded-2xl w-full max-w-lg shadow-pop-lg animate-popIn max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b-2 border-slate-100">
          <h2 className="text-lg font-bold text-slate-800 font-outfit">{title}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-800 transition">
            <X size={20} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export default function Products() {
  const [query, setQuery] = useState('');
  const searchInput = useRef(null);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // null | 'add' | 'edit' | 'delete'
  const [processingImage, setProcessingImage] = useState(false);
  const [selected, setSelected] = useState(null);
  const [newCat, setNewCat] = useState(false);
  const [form, setForm] = useState({ name: '', categoryId: '', price: '', unitOfMeasure: 'cái', tax: '5', description: '', showOnKds: true });
  const [catForm, setCatForm] = useState({ name: '', color: '#6B7280' });

  const load = async () => {
    try {
      const [p, c] = await Promise.all([api.get('/products'), api.get('/categories')]);
      setProducts(p); setCategories(c);
    } finally { setLoading(false); }
  };

  useEffect(() => {
    load();
    const refresh = () => { load().catch(() => toast.error('Không tải lại được danh sách sản phẩm.')); };
    window.addEventListener('cafe:products-changed', refresh);
    window.addEventListener('cafe:admin-changed', refresh);
    return () => {
      window.removeEventListener('cafe:products-changed', refresh);
      window.removeEventListener('cafe:admin-changed', refresh);
    };
  }, []);

  const openAdd = () => { setForm({ name: '', categoryId: categories[0]?.id || '', price: '', unitOfMeasure: 'cái', tax: '5', description: '', showOnKds: true }); setNewCat(false); setCatForm({ name: '', color: '#6B7280' }); setSelected(null); setModal('add'); };
  const openEdit = (p) => { setForm({ name: p.name, categoryId: p.categoryId, price: p.price, unitOfMeasure: p.unitOfMeasure, tax: p.tax, description: p.description || '', showOnKds: p.showOnKds }); setNewCat(false); setSelected(p); setModal('edit'); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (processingImage) return;
    try {
      const payload = { ...form, price: Number(form.price), tax: parseFloat(form.tax), categoryId: newCat ? catForm : form.categoryId };
      if (modal === 'add') await api.post('/products', payload);
      else await api.put(`/products/${selected.id}`, payload);
      toast.success(modal === 'add' ? 'Đã thêm sản phẩm' : 'Đã cập nhật sản phẩm');
      setModal(null); load();
    } catch (err) { toast.error(err.error || 'Thao tác thất bại'); }
  };

  const handleDelete = async () => {
    try { await api.delete(`/products/${selected.id}`); toast.success('Đã ngừng bán sản phẩm'); setModal(null); load(); }
    catch { toast.error('Không thể xóa'); }
  };

  const terms = searchText(query).split(/\s+/).filter(Boolean);
  const filteredProducts = terms.length ? products.filter(product => {
    const text = searchText(`${product.name} ${product.category?.name ?? ''}`);
    return terms.every(term => text.includes(term));
  }) : products;

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-500 font-semibold">Đang tải…</div>;

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-5">
        <div className="flex items-center gap-2">
          <UtensilsCrossed size={24} className="text-[#b76b43]" />
          <h1 className="text-2xl font-black text-slate-800 font-outfit">Sản phẩm</h1>
        </div>
        <button
          onClick={openAdd}
          className="bg-[#b76b43] hover:bg-[#b76b43] text-white border-2 border-slate-800 rounded-xl font-bold px-4 py-2.5 text-sm shadow-pop-sm hover:translate-y-[-2px] active:translate-y-[2px] transition-all flex items-center gap-1.5"
        >
          <Plus size={16} /> Thêm sản phẩm
        </button>
      </div>

      <div className="bg-white border-2 border-slate-800 rounded-2xl overflow-hidden shadow-pop">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-3 sm:px-5 sm:py-4">
          <div role="search" className="flex min-w-0 flex-1 basis-64 items-center gap-2 rounded-xl border-2 border-slate-200 bg-slate-50 pl-3 pr-1 text-slate-500 transition-colors focus-within:border-violet-500 focus-within:bg-white focus-within:text-violet-700">
            <Search size={18} aria-hidden="true" className="shrink-0" />
            <input ref={searchInput} type="search" value={query}
              aria-label="Tìm sản phẩm theo tên hoặc danh mục"
              placeholder="Tìm theo tên hoặc danh mục"
              onChange={event => setQuery(event.target.value)}
              onKeyDown={event => { if (event.key === 'Escape') setQuery(''); }}
              className="h-11 min-w-0 flex-1 bg-transparent text-sm text-slate-800 outline-none [&::-webkit-search-cancel-button]:hidden" />
            {query && (
              <button type="button" aria-label="Xóa tìm kiếm"
                onClick={() => { setQuery(''); searchInput.current.focus(); }}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-lg hover:bg-violet-50 focus-visible:outline-violet-600">
                <X size={17} />
              </button>
            )}
          </div>
          <span role="status" className="text-sm font-semibold text-slate-600 tabular-nums">
            {terms.length > 0 ? `${filteredProducts.length}/${products.length}` : products.length} sản phẩm
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse">
            <thead>
              <tr className="bg-slate-50 text-xs text-slate-500 uppercase font-bold border-b-2 border-slate-800">
                {['Tên', 'Danh mục', 'Giá', 'Thuế', 'Đơn vị', 'Màn hình pha chế', 'Thao tác'].map(h => (
                  <th key={h} className="px-5 py-3.5 text-left font-bold text-slate-600">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProducts.map(p => (
                <tr key={p.id} className="hover:bg-slate-50/50 transition">
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <ProductPhoto name={p.name} image={p.photo?.image} className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                      <div>
                        <div className="text-slate-800 font-bold">{p.name}</div>
                        {p.description && (
                          <div className="text-xs text-slate-400 font-medium mt-0.5 line-clamp-1 max-w-[250px]" title={p.description}>
                            {p.description}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold"
                      style={{ backgroundColor: (p.category?.color || '#6B7280') + '15', color: p.category?.color || '#6B7280', border: `1px solid ${(p.category?.color || '#6B7280')}33` }}>
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.category?.color || '#6B7280' }} />
                      {p.category?.name}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-slate-800 font-bold">{formatVND(p.price)}</td>
                  <td className="px-5 py-4 text-slate-600 font-semibold">{p.tax}%</td>
                  <td className="px-5 py-4 text-slate-600 font-semibold">{p.unitOfMeasure}</td>
                  <td className="px-5 py-4">
                    <span className={`text-xs px-2.5 py-1 rounded-full font-bold border ${p.showOnKds ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30' : 'bg-slate-100 text-slate-400 border-slate-200'}`}>
                      {p.showOnKds ? 'Có' : 'Không'}
                    </span>
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex gap-2">
                      <button
                        onClick={() => openEdit(p)}
                        className="flex items-center gap-1 text-xs font-bold text-violet-600 hover:text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 px-2.5 py-1 rounded-lg transition"
                      >
                        <Edit3 size={12} /> Sửa
                      </button>
                      <button
                        onClick={() => { setSelected(p); setModal('delete'); }}
                        className="flex items-center gap-1 text-xs font-bold text-red-500 hover:text-red-750 bg-red-50 hover:bg-red-100 border border-red-200 px-2.5 py-1 rounded-lg transition"
                      >
                        <Trash2 size={12} /> Ngừng bán
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filteredProducts.length === 0 && (
          <div className="px-4 py-10 text-center text-sm font-semibold text-slate-600">
            {products.length ? 'Không tìm thấy sản phẩm phù hợp. Thử tên món hoặc danh mục khác.' : 'Chưa có sản phẩm.'}
          </div>
        )}
      </div>

      {(modal === 'add' || modal === 'edit') && (
        <Modal title={modal === 'add' ? 'Thêm sản phẩm' : 'Sửa sản phẩm'} onClose={() => setModal(null)}>
          <form onSubmit={handleSubmit} className="space-y-4">
            {modal === 'edit' && (
              <ProductImageField
                product={selected}
                image={form.image}
                onChange={image => setForm(current => ({ ...current, image }))}
                onBusy={setProcessingImage}
              />
            )}
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Tên *</label>
              <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
                className="w-full bg-white border-2 border-slate-200 text-slate-800 rounded-xl px-3 py-2.5 focus:outline-none focus:border-[#b76b43] transition font-semibold" />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Danh mục *</label>
              <select value={newCat ? '__new__' : form.categoryId}
                onChange={e => { if (e.target.value === '__new__') setNewCat(true); else { setNewCat(false); setForm({ ...form, categoryId: e.target.value }); } }}
                className="w-full bg-white border-2 border-slate-200 text-slate-800 rounded-xl px-3 py-2.5 focus:outline-none focus:border-[#b76b43] transition font-semibold">
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                <option value="__new__">+ Tạo danh mục mới</option>
              </select>
            </div>
            {newCat && (
              <div className="bg-slate-50 border-2 border-slate-200 rounded-xl p-4 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Tên danh mục mới</label>
                  <input value={catForm.name} onChange={e => setCatForm({ ...catForm, name: e.target.value })}
                    className="w-full bg-white border-2 border-slate-200 text-slate-800 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#b76b43] font-semibold" />
                </div>
                <div className="flex items-center gap-3">
                  <label className="text-xs font-bold text-slate-600">Màu</label>
                  <input type="color" value={catForm.color} onChange={e => setCatForm({ ...catForm, color: e.target.value })}
                    className="w-10 h-10 rounded cursor-pointer border-2 border-slate-800 bg-transparent p-0 overflow-hidden" />
                  <div className="w-6 h-6 rounded-full border border-slate-200 shadow-pop-sm" style={{ backgroundColor: catForm.color }} />
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Giá (VND) *</label>
                <input required type="number" step="1" min="0" placeholder="30000" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })}
                  className="w-full bg-white border-2 border-slate-200 text-slate-800 rounded-xl px-3 py-2.5 focus:outline-none focus:border-[#b76b43] transition font-semibold" />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Thuế (%)</label>
                <input type="number" step="0.01" min="0" value={form.tax} onChange={e => setForm({ ...form, tax: e.target.value })}
                  className="w-full bg-white border-2 border-slate-200 text-slate-800 rounded-xl px-3 py-2.5 focus:outline-none focus:border-[#b76b43] transition font-semibold" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Đơn vị tính</label>
              <input list="product-units" required value={form.unitOfMeasure} onChange={e => setForm({ ...form, unitOfMeasure: e.target.value })}
                className="w-full bg-white border-2 border-slate-200 text-slate-800 rounded-xl px-3 py-2.5 focus:outline-none focus:border-[#b76b43] transition font-semibold" />
              <datalist id="product-units">
                {UNITS.map(u => <option key={u} value={u} />)}
              </datalist>
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Mô tả</label>
              <textarea rows={2} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })}
                className="w-full bg-white border-2 border-slate-200 text-slate-800 rounded-xl px-3 py-2.5 focus:outline-none focus:border-[#b76b43] transition font-semibold resize-none" />
            </div>
            <div className="flex items-center justify-between bg-slate-50 border border-slate-200 p-3 rounded-xl">
              <label className="text-sm font-bold text-slate-700">Hiển thị trên màn hình pha chế</label>
              <button
                type="button"
                onClick={() => setForm({ ...form, showOnKds: !form.showOnKds })}
                className={`w-12 h-7 rounded-full border-2 border-slate-800 transition ${form.showOnKds ? 'bg-[#b76b43]' : 'bg-slate-200'} relative`}
              >
                <span className={`absolute top-0.5 w-5 h-5 bg-white border-2 border-slate-800 rounded-full shadow transition-all ${form.showOnKds ? 'left-[calc(100%-1.375rem)]' : 'left-0.5'}`} />
              </button>
            </div>
            <div className="flex gap-3 pt-2">
              <button type="button" onClick={() => setModal(null)} className="flex-1 bg-slate-100 hover:bg-slate-200 border-2 border-slate-200 text-slate-700 py-2.5 rounded-xl transition font-bold text-sm">Hủy</button>
              <button type="submit" disabled={processingImage} className="disabled:opacity-50 flex-1 bg-[#b76b43] hover:bg-[#b76b43] text-white border-2 border-slate-800 py-2.5 rounded-xl transition font-bold text-sm shadow-pop-sm hover:translate-y-[-1px] active:translate-y-[1px]">
                {modal === 'add' ? 'Thêm sản phẩm' : 'Lưu thay đổi'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'delete' && (
        <Modal title="Ngừng bán sản phẩm" onClose={() => setModal(null)}>
          <p className="text-slate-600 mb-6 font-semibold">Bạn có muốn ngừng bán <span className="text-slate-800 font-extrabold">"{selected?.name}"</span>? Sản phẩm sẽ được ẩn khỏi màn hình bán hàng.</p>
          <div className="flex gap-3">
            <button onClick={() => setModal(null)} className="flex-1 bg-slate-100 hover:bg-slate-200 border-2 border-slate-200 text-slate-700 py-2.5 rounded-xl transition font-bold text-sm">Hủy</button>
            <button onClick={handleDelete} className="flex-1 bg-red-500 hover:bg-red-650 text-white border-2 border-slate-800 py-2.5 rounded-xl transition font-bold text-sm shadow-pop-sm hover:translate-y-[-1px] active:translate-y-[1px]">Ngừng bán</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
