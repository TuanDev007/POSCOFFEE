/* Lucian UX/UI Prompt #044 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#044 */
import { useEffect, useId, useState } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import api from '../../api/client';
import { formatVND } from '../../utils/currency';
import ProductPhoto from '../ui/ProductPhoto';

export default function SuggestedProducts({ items, products, onAdd }) {
  const [expanded, setExpanded] = useState(true);
  const [result, setResult] = useState(null);
  const panelId = useId();
  const productId = items.at(-1)?.productId;

  useEffect(() => {
    if (!productId) return;
    const controller = new AbortController();
    api.get(`/products/frequently-together/${productId}`, { signal: controller.signal })
      .then(data => {
        if (!controller.signal.aborted && Array.isArray(data)) {
          setResult({ productId, ids: data.map(product => product.id) });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult(null);
      });
    return () => controller.abort();
  }, [productId]);

  if (!productId || result?.productId !== productId) return null;
  const inCart = new Set(items.map(item => item.productId));
  const choices = result.ids
    .filter(id => !inCart.has(id))
    .map(id => products.find(product => product.id === id))
    .filter(Boolean);
  if (!choices.length) return null;

  return (
    <section className={`rounded-[20px] bg-white border border-violet-200 motion-safe:transition-all duration-500 ${expanded ? '-translate-y-0.5 shadow-sm' : ''}`}>
      <button type="button" aria-expanded={expanded} aria-controls={panelId}
        onClick={() => setExpanded(value => !value)}
        className="group flex items-center gap-2 w-full min-h-12 px-3 text-sm text-violet-800 font-bold rounded-[20px] focus-visible:outline-violet-600">
        <Sparkles size={16} /> Gợi ý gọi thêm ({choices.length})
        <span aria-hidden="true" className="relative ml-auto grid place-items-center w-[30px] h-[30px] bg-violet-50 rounded-full group-hover:scale-110 group-active:scale-90 motion-safe:transition-transform">
          <span className="absolute w-3 h-0.5 bg-current rounded-full" />
          <span className={`absolute w-3 h-0.5 bg-current rounded-full motion-safe:transition-transform duration-500 ${expanded ? '' : 'rotate-90'}`} />
        </span>
      </button>
      <div id={panelId} aria-hidden={!expanded} className={`grid motion-safe:transition-[grid-template-rows] duration-300 ${expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
        <div className="overflow-hidden">
          <div className="px-2 pb-2 divide-y divide-slate-100">
            {choices.map(product => (
              <button key={product.id} type="button" disabled={!expanded}
                aria-label={`Thêm ${product.name}, ${formatVND(product.price)}`}
                onClick={() => onAdd(product)}
                className="w-full flex items-center gap-2 px-1.5 py-2 rounded-xl text-left hover:bg-violet-50 focus-visible:outline-violet-600 focus-visible:-outline-offset-2">
                <ProductPhoto name={product.name} image={product.photo?.image} className="w-11 h-11 rounded-lg object-cover shrink-0" />
                <span className="min-w-0 flex-1 text-sm font-semibold text-slate-800 break-words">
                  {product.name}
                  <span className="block text-xs text-slate-600 mt-1 tabular-nums">{formatVND(product.price)}</span>
                </span>
                <span className="rounded-full p-2 bg-violet-100 text-violet-800"><Plus size={16} /></span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
