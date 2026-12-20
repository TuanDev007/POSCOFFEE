import ThemeToggle from '../ThemeToggle';
import { lazy, Suspense, useState } from 'react';
import { Outlet, NavLink, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { roleLabel } from '../../components/pos/labels';
import api from '../../api/client';
import toast from 'react-hot-toast';
import {
  LayoutDashboard, UtensilsCrossed, Tag, CreditCard,
  LayoutGrid, Ticket, Users, BarChart3, LogOut,
  Coffee, Monitor, ChevronRight, Menu, Package, Settings, Sparkles, X
} from 'lucide-react';

const AiCopilot = lazy(() => import('../ai/AiCopilot'));

const navItems = [
  { to: '/backend', label: 'Tổng quan', icon: LayoutDashboard, end: true },
  { to: '/backend/products', label: 'Sản phẩm', icon: UtensilsCrossed, end: false },
  { to: '/backend/inventory', label: 'Kho & định lượng', icon: Package, end: false },
  { to: '/backend/categories', label: 'Danh mục', icon: Tag, end: false },
  { to: '/backend/payment-methods', label: 'Phương thức thanh toán', icon: CreditCard, end: false },
  { to: '/backend/tables', label: 'Tầng và bàn', icon: LayoutGrid, end: false },
  { to: '/backend/coupons', label: 'Mã giảm giá và khuyến mãi', icon: Ticket, end: false },
  { to: '/backend/users', label: 'Người dùng', icon: Users, end: false },
  { to: '/backend/reports', label: 'Báo cáo', icon: BarChart3, end: false },
  { to: '/backend/ai-settings', label: 'Cài đặt AI', icon: Settings, end: false },
];

export default function BackendLayout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const assistantOpen = params.get('ai') === '1';
  function toggleAssistant(open) {
    const next = new URLSearchParams(params);
    if (open) next.set('ai', '1');
    else next.delete('ai');
    setParams(next, { replace: true });
    setSidebarOpen(false);
  }

  const handleLogout = async () => {
    try {
      await api.post('/auth/logout');
    } catch { /* ignore network errors on logout */ }
    logout();
    toast.success('Đã đăng xuất');
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden" style={{ background: '#F8F7F0' }}>

      {/* ── Mobile Sidebar Overlay Background ── */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-[#1c120c]/60 backdrop-blur-xs z-40 lg:hidden"
        />
      )}

      {/* ── Sidebar ── */}
      <aside
        className={`
          fixed inset-y-0 left-0 z-50 w-64 flex flex-col shrink-0 border-r-2 bg-white transition-transform duration-300 ease-in-out
          lg:static lg:translate-x-0
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
        `}
        style={{
          borderColor: 'var(--brand-border)',
          boxShadow: '4px 0px 0px 0px var(--brand-shadow)',
          fontFamily: "'Be Vietnam Pro', system-ui, sans-serif",
        }}
      >
        {/* Mobile Close Button */}
        <div className="lg:hidden absolute top-5 right-4">
          <button
            onClick={() => setSidebarOpen(false)}
            aria-label="Đóng trình đơn"
            className="text-slate-400 hover:text-slate-800 p-1.5 rounded-lg hover:bg-slate-50 transition"
          >
            <X size={18} />
          </button>
        </div>

        {/* Brand header */}
        <div className="px-5 py-5 border-b-2" style={{ borderColor: 'var(--brand-border)' }}>
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center border-2 border-[var(--brand-fg)]"
              style={{ background: 'var(--brand-accent)', boxShadow: '3px 3px 0px 0px var(--brand-shadow)' }}
            >
              <Coffee size={18} strokeWidth={2.5} color="#fff" />
            </div>
            <div>
              <div
                className="text-lg font-bold leading-none"
                style={{ fontFamily: "'Be Vietnam Pro', system-ui, sans-serif", color: 'var(--brand-fg)' }}
              >
                {user?.organizationName || 'Cafe POS'}
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-wider mt-0.5"
                style={{ color: 'var(--brand-muted-fg)' }}>
                Quản trị
              </div>
            </div>
          </div>
        </div>

        {/* Nav links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          <button type="button" aria-expanded={assistantOpen} aria-controls="cafe-copilot-panel"
            onClick={() => toggleAssistant(!assistantOpen)}
            className="flex min-h-11 w-full items-center gap-3 rounded-xl border-2 border-violet-200 bg-violet-50 px-3 text-sm font-bold text-violet-800 hover:bg-violet-100 focus-visible:outline-violet-600">
            <Sparkles size={17} strokeWidth={2.5} aria-hidden="true" />
            Trợ lý AI
          </button>
          {navItems.map(item => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${isActive ? 'text-white' : 'hover:bg-[var(--brand-muted)]'
                  }`
                }
                style={({ isActive }) =>
                  isActive
                    ? {
                      background: "var(--brand-accent)",
                      boxShadow: '3px 3px 0px 0px var(--brand-shadow)',
                      border: '2px solid var(--brand-fg)',
                      color: '#fff',
                    }
                    : { color: 'var(--brand-muted-fg)', border: '2px solid transparent' }
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon size={16} strokeWidth={2.5} color={isActive ? '#fff' : 'var(--brand-muted-fg)'} />
                    <span>{item.label}</span>
                    {isActive && (
                      <ChevronRight size={14} strokeWidth={2.5} color="#fff" className="ml-auto" />
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
        <div className="px-3 pb-2"><ThemeToggle /></div>

        {/* Footer */}
        <div className="px-4 py-4 border-t-2 space-y-2" style={{ borderColor: 'var(--brand-border)' }}>
          {/* User badge */}
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-xl"
            style={{ background: 'var(--brand-muted)' }}
          >
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center border-2 border-[var(--brand-fg)] text-white text-xs font-bold shrink-0"
              style={{ background: 'var(--brand-accent)' }}
            >
              {user?.name?.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold truncate" style={{ color: 'var(--brand-fg)', fontFamily: "'Be Vietnam Pro', system-ui, sans-serif" }}>
                {user?.name}
              </div>
              <div className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--brand-muted-fg)' }}>
                {roleLabel(user?.role)}
              </div>
            </div>
          </div>

          {/* POS button */}
          <button
            onClick={() => {
              setSidebarOpen(false);
              navigate('/pos');
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold border-2 transition-all duration-200 hover:shadow-pop-sm"
            style={{
              background: 'var(--brand-tertiary)',
              borderColor: 'var(--brand-fg)',
              color: '#30251e',
              fontFamily: "'Be Vietnam Pro', system-ui, sans-serif",
              boxShadow: '2px 2px 0px 0px var(--brand-shadow)',
            }}
          >
            <Monitor size={14} strokeWidth={2.5} />
            Mở màn hình bán hàng
          </button>

          {/* Logout */}
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold border-2 border-transparent transition-all duration-200"
            style={{ color: '#EF4444', fontFamily: "'Be Vietnam Pro', system-ui, sans-serif" }}
            onMouseEnter={e => { e.currentTarget.style.background = '#FEF2F2'; e.currentTarget.style.borderColor = '#FECACA'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.borderColor = 'transparent'; }}
          >
            <LogOut size={14} strokeWidth={2.5} />
            Đăng xuất
          </button>
        </div>
      </aside>

      {/* ── Main content wrapper ── */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Mobile Header Bar */}
        <header className="lg:hidden flex items-center justify-between px-5 py-4 border-b-2 bg-white border-slate-200 shrink-0 select-none">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              aria-label="Mở trình đơn"
              className="p-2 border-2 border-slate-800 rounded-xl bg-white shadow-pop-xs hover:translate-y-[-1px] active:translate-y-[1px] transition-all"
            >
              <Menu size={16} strokeWidth={2.5} className="text-slate-800" />
            </button>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center border-2 border-[var(--brand-fg)] bg-[#804623] shadow-pop-xs">
                <Coffee size={14} strokeWidth={2.5} color="#fff" />
              </div>
              <span className="text-sm md:text-base font-bold text-slate-800 font-outfit leading-none">{user?.organizationName || 'Quản trị Cafe POS'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/pos')}
              className="p-2 border-2 border-slate-800 rounded-xl bg-[var(--brand-bg)] shadow-pop-xs hover:translate-y-[-1px] active:translate-y-[1px] transition-all"
              title="Mở màn hình bán hàng"
            >
              <Monitor size={14} strokeWidth={2.5} className="text-slate-800" />
            </button>
            <div className="w-8 h-8 rounded-full border-2 border-slate-800 bg-[#804623] text-white text-xs font-bold flex items-center justify-center select-none font-outfit">
              {user?.name?.charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        {/* Main page content area */}
        <main
          className="flex-1 overflow-y-auto"
          style={{
            background: 'var(--brand-bg)',
            fontFamily: "'Be Vietnam Pro', system-ui, sans-serif",
          }}
        >
          {/* Dot grid header strip */}
          <div className="dot-grid h-1 opacity-40" />
          <div className="p-4 sm:p-6">
            <Outlet />
          </div>
        </main>
      </div>
      <Suspense fallback={null}>
        <AiCopilot key={user?.id} open={assistantOpen} onOpenChange={toggleAssistant} />
      </Suspense>
    </div>
  );
}
