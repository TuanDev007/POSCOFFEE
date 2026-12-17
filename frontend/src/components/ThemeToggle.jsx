import { Moon, Sun } from 'lucide-react';
import { useState } from 'react';

export default function ThemeToggle({ compact = false }) {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  const Icon = dark ? Sun : Moon;
  const label = dark ? 'Chuyển sang nền sáng' : 'Chuyển sang nền tối';

  function toggle() {
    const theme = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    setDark(!dark);
    try {
      localStorage.setItem('cafe-theme', theme);
    } catch { /* Private browsing may disable storage. */ }
  }

  return (
    <button type="button" onClick={toggle} title={label} aria-label={label}
      className={`inline-flex min-h-11 min-w-11 items-center gap-3 rounded-xl text-sm font-semibold text-brand-fg hover:bg-brand-muted focus-visible:outline-brand-link ${compact ? 'justify-center border border-brand-border bg-white' : 'w-full px-3'}`}>
      <Icon size={18} aria-hidden="true" />
      {!compact && (dark ? 'Bật nền sáng' : 'Bật nền tối')}
    </button>
  );
}
