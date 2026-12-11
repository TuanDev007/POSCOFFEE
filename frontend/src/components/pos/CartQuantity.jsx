/* Lucian UX/UI Prompt #018 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#018 */
import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { formatVND } from '../../utils/currency';
import './CartQuantity.css';

const digits = Array.from({ length: 10 }, (_, digit) => <span key={digit}>{digit}</span>);

export default function CartQuantity({ name, quantity, price, onChange }) {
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
    const delta = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
    if (delta) {
      event.preventDefault();
      onChange(delta);
    }
  }

  return (
    <div className="cart-quantity-row">
      <div className="cart-quantity" role="group" aria-label={`Quantity for ${name}`} onKeyDown={onKeyDown}>
        <button type="button" aria-label={`Remove one ${name}`} onClick={() => onChange(-1)}><Minus size={17} /></button>
        <span className="cart-quantity-number" aria-hidden="true">
          {String(quantity).split('').map((digit, index, all) => (
            <span key={all.length - index} className="cart-digit" style={{ transform: `translateY(-${digit}em)` }}>{digits}</span>
          ))}
        </span>
        <button type="button" className="cart-add-one" aria-label={`Add one ${name}`} onClick={() => onChange(1)}><Plus size={17} /></button>
      </div>
      <div className="cart-line-amount" aria-hidden="true"><small>Thành tiền</small><strong>{formatVND(shown)}</strong></div>
      <span className="sr-only" role="status">{name}, quantity {quantity}, line total {formatVND(amount)}</span>
    </div>
  );
}
