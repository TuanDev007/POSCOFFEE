/* Lucian UX/UI Prompt #219 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#219 */
import { useState } from 'react'
import { ChevronDown, Layers } from 'lucide-react'
import './preview.css'

const screens = [
  ['/pos', 'Bán hàng'],
  ['/backend', 'Tổng quan'],
  ['/backend/products', 'Sản phẩm'],
  ['/backend/reports', 'Báo cáo'],
  ['/kitchen', 'Bếp'],
  ['/login', 'Đăng nhập'],
  ['/signup', 'Đăng ký'],
]

export default function PreviewBar() {
  const [dark, setDark] = useState(() => sessionStorage.getItem('preview-theme') !== 'light')
  const label = dark ? 'Xem bản sáng' : 'Xem bản tối'

  function switchTheme(event) {
    const root = document.documentElement
    const change = () => {
      root.dataset.theme = dark ? 'light' : 'dark'
      sessionStorage.setItem('preview-theme', root.dataset.theme)
      setDark(!dark)
    }
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      change()
      return
    }
    // Reveal the live page without mounting two copies of the POS or losing its cart.
    const button = event.currentTarget.getBoundingClientRect()
    root.style.setProperty('--cx', (button.left + button.width / 2) + 'px')
    root.style.setProperty('--cy', (button.top + button.height / 2) + 'px')
    document.startViewTransition(change)
  }

  return (
    <div className="ux u219" role="region" aria-label="Xem trước giao diện">
      <div className="u219-title">
        <Layers size={16} />
        <strong>Xem trước</strong>
        <span>Dữ liệu mẫu</span>
      </div>
      <nav aria-label="Chuyển màn hình">
        {screens.map(([href, title]) => <a key={href} href={href}>{title}</a>)}
      </nav>
      <div className="u219-pages">
        <select aria-label="Chuyển màn hình" value="" onChange={e => location.assign(e.target.value)}>
          <option value="" disabled>Màn hình</option>
          {screens.map(([href, title]) => <option key={href} value={href}>{title}</option>)}
        </select>
        <ChevronDown size={14} />
      </div>
      <button type="button" className="u219-tg" onClick={switchTheme}
        title={label} aria-label={label} aria-pressed={dark}>
        <svg className="u219-sun" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="3" fill="currentColor" />
          <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M8 1.5v1.4M8 13.1v1.4M1.5 8h1.4M13.1 8h1.4M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1" />
          </g>
        </svg>
        <svg className="u219-moon" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M13.5 9.8A5.6 5.6 0 0 1 6.2 2.5a5.6 5.6 0 1 0 7.3 7.3z" fill="currentColor" />
        </svg>
      </button>
    </div>
  )
}
