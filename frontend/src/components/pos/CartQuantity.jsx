/* Lucian UX/UI Prompt #018 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#018 */
import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { formatVND } from '../../utils/currency';
import './CartQuantity.css';

import { parseQuantity } from './cartAssistant.js';

export default function CartQuantity({ name, quantity, price, onChange }) {
  const [empty, setEmpty] = useState(false);
  const amount = quantity * price;
  const [shown, setShown] = useState(amount);
  const current = useRef(amount);

  useEffect(() => {
    const startValue = current.current;
    if (startValue === amount) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const start = performance.now();
    let frame;
    const tick = now => {
      const progress = motion.matches ? 1 : Math.min(1, (now - start) / 520);
      current.current = Math.round(startValue + (amount - startValue) * (1 - (1 - progress) ** 3));
      setShown(current.current);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [amount]);

  function onKeyDown(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      setEmpty(false);
      onChange(Math.max(1, Math.min(99, quantity + (event.key === 'ArrowUp' ? 1 : -1))));
    }
  }

  return (
    <div className="cart-quantity-row">
      <div className="cart-quantity" role="group" aria-label={`Số lượng ${name}`}>
        <button type="button" aria-label={`Bớt một ${name}`} disabled={quantity <= 1} onClick={() => onChange(quantity - 1)}><Minus size={17} /></button>
        <input className="cart-quantity-number" type="text" inputMode="numeric"
          aria-label={`Số lượng ${name} (1–99)`} value={empty ? '' : quantity}
          onFocus={event => event.target.select()}
          onBlur={() => setEmpty(false)}
          onKeyDown={onKeyDown}
          onChange={event => {
            const value = event.target.value;
            const next = parseQuantity(value);
            if (value === '') setEmpty(true);
            if (next !== null) {
              setEmpty(false);
              onChange(next);
            }
          }}
        />
        <button type="button" className="cart-add-one" aria-label={`Thêm một ${name}`} disabled={quantity >= 99} onClick={() => onChange(quantity + 1)}><Plus size={17} /></button>
      </div>
      <div className="cart-line-amount" aria-hidden="true"><small>Thành tiền</small><strong>{formatVND(shown)}</strong></div>
      <span className="sr-only" role="status">{name}, số lượng {quantity}, thành tiền {formatVND(amount)}</span>
    </div>
  );
}
