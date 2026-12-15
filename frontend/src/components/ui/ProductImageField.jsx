/* Lucian UX/UI Prompt #432 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#432 */
import { useEffect, useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import toast from 'react-hot-toast';
import ProductPhoto from './ProductPhoto';

async function prepareImage(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    throw new Error('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB.');
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    bitmap.close();
  }
}

export default function ProductImageField({ product, image, onChange, onBusy }) {
  const input = useRef(null);
  const request = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => {
    request.current++;
    onBusy(false);
  }, [onBusy]);

  async function choose(file) {
    if (!file) return;
    const id = ++request.current;
    setBusy(true);
    onBusy(true);
    try {
      const result = await prepareImage(file);
      if (id === request.current) onChange(result);
    } catch (error) {
      if (id === request.current) toast.error(error instanceof DOMException ? 'Không đọc được ảnh. Hãy chọn ảnh khác.' : error.message);
    } finally {
      if (id === request.current) {
        setBusy(false);
        onBusy(false);
      }
    }
  }

  return (
    <div>
      <div className="text-sm font-bold text-slate-700 mb-1">Ảnh sản phẩm</div>
      <input hidden type="file" ref={input} accept="image/jpeg,image/png,image/webp"
        onChange={event => {
          choose(event.target.files[0]);
          event.target.value = '';
        }} />
      <button type="button" onClick={() => input.current.click()}
        onDragOver={event => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={event => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files[0]); }}
        className={`flex items-center gap-3 w-full p-3 rounded-2xl border-2 text-left focus-visible:outline-violet-600 motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-[cubic-bezier(.3,1.5,.5,1)] ${dragging ? 'border-violet-500 bg-violet-50 motion-safe:scale-[1.03]' : 'border-dashed border-slate-300 hover:border-violet-400'}`}>
        <ProductPhoto name={product.name} image={image === undefined ? product.photo?.image : image}
          className="pointer-events-none w-20 h-20 object-cover rounded-xl shrink-0" />
        <span className="pointer-events-none">
          <span className="flex items-center gap-2 font-bold text-sm text-violet-700"><ImagePlus size={18} />{busy ? 'Đang xử lý…' : 'Chọn ảnh mới'}</span>
          <span className="block text-xs leading-5 text-slate-500 mt-1">Kéo thả ảnh JPG, PNG hoặc WebP vào đây. Tối đa 5 MB.</span>
        </span>
      </button>
      {image !== undefined && <button type="button" disabled={busy} onClick={() => onChange(undefined)} className="text-sm mt-2 text-violet-700">Hoàn tác đổi ảnh</button>}
      {image === undefined && product.photo && <button type="button" disabled={busy} onClick={() => onChange(null)} className="text-sm mt-2 text-rose-700">Gỡ ảnh đã tải lên</button>}
    </div>
  );
}
