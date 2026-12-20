import ThemeToggle from '../../components/ThemeToggle';
import { formatVND } from '../../utils/currency';
import { roleLabel } from '../../components/pos/labels';
import { useEffect, useState, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import api from '../../api/client';
import toast from 'react-hot-toast';
import OrderView from './OrderView';
import OrdersList from './OrdersList';
import CustomerManagement from './CustomerManagement';
import FloorPopup from './FloorPopup';
import SessionSummaryModal from '../../components/ui/SessionSummaryModal';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import LoadingSpinner from '../../components/ui/LoadingSpinner';
import {
  Coffee, Receipt, ClipboardList, UserCircle, LayoutGrid,
  ChefHat, LogOut, Lock, LayoutDashboard, Sparkles,
  UtensilsCrossed, Tag, Ticket, BarChart3, Settings, ChevronRight,
  ShoppingBag, TrendingUp, Coins, Package, Clock, Activity
} from 'lucide-react';

/* ── session timer ──────────────────────────────── */
function useSessionTimer(openedAt) {
  const [elapsed, setElapsed] = useState('');
  useEffect(() => {
    if (!openedAt) return;
    const tick = () => {
      const ms = Date.now() - new Date(openedAt);
      const totalMins = Math.floor(ms / 60000);
      const hrs = Math.floor(totalMins / 60);
      const mins = totalMins % 60;
      setElapsed(hrs > 0 ? `${hrs} giờ ${mins} phút` : `${mins} phút`);
    };
    const initialTick = setTimeout(tick, 0);
    const id = setInterval(tick, 60000);
    return () => {
      clearTimeout(initialTick);
      clearInterval(id);
    };
  }, [openedAt]);
  return openedAt ? elapsed : '';
}

const FONT_HEADING = "'Be Vietnam Pro', system-ui, sans-serif";
const FONT_BODY    = "'Be Vietnam Pro', system-ui, sans-serif";
const BG           = 'var(--brand-bg)';
const FG           = 'var(--brand-fg)';
const ACCENT       = '#804623';
const AMBER        = '#FBBF24';
const PINK         = '#b76b43';
const EMERALD      = '#34D399';
const MUTED_FG     = 'var(--brand-muted-fg)';
const BORDER       = 'var(--brand-border)';

const TAB_ACCENTS = {
  order:        ACCENT,
  'orders-list': EMERALD,
  customers:    PINK,
  'table-view': AMBER,
  kitchen:      EMERALD,
};

export default function PosTerminal() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();

  // Restore last active tab from sessionStorage on refresh
  const [currentView, setCurrentView] = useState(
    () => sessionStorage.getItem('pos-active-tab') || 'welcome'
  );

  // Wrapper that persists the tab before setting state
  const setView = (view) => {
    if (view === 'welcome') {
      sessionStorage.removeItem('pos-active-tab');
    } else {
      sessionStorage.setItem('pos-active-tab', view);
    }
    setCurrentView(view);
  };
  const [selectedTable, setSelectedTable] = useState(null);
  const [currentOrder, setCurrentOrder] = useState(null);
  const [showFloorPopup, setShowFloorPopup] = useState(false);
  const [session, setSession] = useState(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const [draftCount, setDraftCount] = useState(0);
  const [closeLoading, setCloseLoading] = useState(false);
  const [closingSummary, setClosingSummary] = useState(null);
  const [closedSession, setClosedSession] = useState(null);
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [showHamburger, setShowHamburger] = useState(false);
  const [dashStats, setDashStats] = useState(null);

  const sessionTimer = useSessionTimer(session?.openedAt);

  useEffect(() => {
    const init = async () => {
      setSessionLoading(true);
      try {
        let s = await api.get('/session/current');
        if (!s) s = await api.post('/session/open');
        setSession(s);
      } catch { toast.error('Không mở được ca'); }
      finally { setSessionLoading(false); }
    };
    init();
  }, []);

  useEffect(() => {
    if (currentView !== 'welcome') return;
    let active = true;
    api.get('/reports/dashboard?period=today').then(data => {
      if (active) setDashStats(data);
    }).catch(() => { /* The dashboard cards are optional. */ });
    return () => { active = false; };
  }, [currentView]);

  const loadOrder = location.state?.loadOrder;
  const [handledOrderLocation, setHandledOrderLocation] = useState(null);
  if (loadOrder && handledOrderLocation !== location.key) {
    setHandledOrderLocation(location.key);
    setCurrentOrder(loadOrder);
    setSelectedTable(loadOrder.table);
    // A specific order comes from navigation state, so keep the persisted tab.
    setCurrentView('order');
  }

  useEffect(() => {
    if (loadOrder) {
      window.history.replaceState({ ...window.history.state, usr: null }, document.title);
    }
  }, [loadOrder]);

  useEffect(() => {
    if (!sessionLoading && !session && !showSummaryModal) {
      toast('Vui lòng mở ca trước', { icon: '🔒' });
      navigate('/backend');
    }
  }, [sessionLoading, session, navigate, showSummaryModal]);

  const handleTableSelect = (table, existingOrder = null) => {
    setSelectedTable(table); setCurrentOrder(existingOrder);
    setShowFloorPopup(false); setView('order');
  };
  const handleNoTable = () => {
    setSelectedTable(null); setCurrentOrder(null);
    setShowFloorPopup(false); setView('order');
  };
  const handleLogout = async () => {
    sessionStorage.removeItem('pos-active-tab');
    try { await api.post('/auth/logout'); } catch { /* Clear the local session even if the server is unavailable. */ }
    logout(); navigate('/login'); toast.success('Đã đăng xuất');
  };

  const openCloseConfirm = async () => {
    try { const { count } = await api.get('/session/draft-count'); setDraftCount(count); } catch { setDraftCount(0); }
    setShowCloseConfirm(true); setMenuOpen(false);
  };

  const handleCloseSession = async () => {
    setCloseLoading(true);
    try {
      await api.post('/session/close');
      const summary = await api.get('/reports/dashboard?period=today');
      setClosedSession(session); setClosingSummary(summary);
      setSession(null); setShowCloseConfirm(false); setShowSummaryModal(true);
      sessionStorage.removeItem('pos-active-tab');
      toast.success('Đã đóng ca');
    } catch (err) { toast.error(err.error || 'Không đóng được ca'); }
    finally { setCloseLoading(false); }
  };

  const tabs = [
    { id: 'order',        label: 'Tạo đơn',   Icon: Receipt },
    { id: 'orders-list',  label: 'Đơn hàng',      Icon: ClipboardList },
    { id: 'customers',    label: 'Khách hàng',   Icon: UserCircle },
    { id: 'table-view',   label: 'Sơ đồ bàn',  Icon: LayoutGrid },
    { id: 'kitchen',      label: 'Màn hình pha chế', Icon: ChefHat },
  ];

  const handleTabChange = (tabId) => {
    if (tabId === 'table-view') {
      setShowFloorPopup(true);
    } else if (tabId === 'kitchen') {
      navigate('/kitchen');
    } else {
      setView(tabId);
    }
    setMenuOpen(false);
  };

  const handleOrderComplete = useCallback(() => {
    setSelectedTable(null);
    setCurrentOrder(null);
  }, []);

  /* ── Loading ── */
  if (sessionLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4" style={{ background: BG }}>
        <div className="w-16 h-16 rounded-2xl flex items-center justify-center border-2 border-[var(--brand-fg)]"
             style={{ background: ACCENT, boxShadow: '4px 4px 0px 0px var(--brand-shadow)' }}>
          <Coffee size={28} strokeWidth={2.5} color="#fff" />
        </div>
        <LoadingSpinner size="lg" />
        <p className="text-sm font-semibold" style={{ color: MUTED_FG, fontFamily: FONT_BODY }}>Đang mở ca bán hàng…</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-dvh overflow-hidden" style={{ background: BG, fontFamily: FONT_BODY }}>

      {/* ── Top Navigation Bar ─────────────────────────── */}
      <header
        className="px-3 xl:px-4 py-2.5 flex items-center gap-2 xl:gap-4 shrink-0 z-30"
        style={{ background: 'var(--brand-card)', borderBottom: `2px solid ${BORDER}`, boxShadow: '0 2px 0px 0px var(--brand-shadow)' }}
      >
        <button
          onClick={() => setView('welcome')}
          className="flex items-center gap-2.5 shrink-0 xl:mr-3 hover:opacity-80 transition text-left"
        >
          <div className="w-9 h-9 rounded-xl flex items-center justify-center border-2 border-[var(--brand-fg)]"
               style={{ background: ACCENT, boxShadow: '3px 3px 0px 0px var(--brand-shadow)' }}>
            <Coffee size={17} strokeWidth={2.5} color="#fff" />
          </div>
          <div>
            <div className="font-bold leading-none" style={{ fontFamily: FONT_HEADING, color: FG, fontSize: 16 }}>Cafe POS</div>
            <div className="text-[9px] font-semibold uppercase tracking-wider" style={{ color: MUTED_FG }}>Thu ngân</div>
          </div>
        </button>

        {/* Tabs */}
        <nav className="hidden lg:flex shrink-0 items-center gap-0.5 xl:gap-1">
          {tabs.map(tab => {
            const TabIcon = tab.Icon;
            const active = showFloorPopup ? tab.id === 'table-view' : currentView === tab.id;
            const accent = TAB_ACCENTS[tab.id];
            return (
              <button
                key={tab.id}
                onClick={() => handleTabChange(tab.id)}
                className="flex min-h-11 items-center gap-1.5 whitespace-nowrap px-1.5 xl:px-3 rounded-xl text-sm font-semibold transition-all duration-200"
                style={active
                  ? { background: accent, color: '#fff', border: `2px solid ${FG}`, boxShadow: '3px 3px 0px 0px var(--brand-shadow)' }
                  : { background: 'transparent', color: MUTED_FG, border: '2px solid transparent' }}
                onMouseEnter={e => { if (!active) { e.currentTarget.style.background = 'var(--brand-muted)'; e.currentTarget.style.color = FG; } }}
                onMouseLeave={e => { if (!active) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = MUTED_FG; } }}
              >
                <TabIcon size={15} strokeWidth={2.5} />
                <span>{tab.label}</span>
              </button>
            );
          })}
          <button
            onClick={() => navigate('/service')}
            className="flex min-h-11 items-center gap-1.5 whitespace-nowrap px-1.5 xl:px-3 rounded-xl text-sm font-semibold transition-all duration-200"
            style={{ background: 'transparent', color: MUTED_FG, border: '2px solid transparent' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--brand-muted)'; e.currentTarget.style.color = FG; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = MUTED_FG; }}
          >
            <UtensilsCrossed size={15} strokeWidth={2.5} />
            <span>Màn hình phục vụ</span>
          </button>
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2 ml-auto shrink-0">
          {/* Table chip */}
          <button
            onClick={() => setShowFloorPopup(true)}
            className="flex min-h-11 items-center gap-1.5 whitespace-nowrap px-1.5 xl:px-3 rounded-xl text-sm font-semibold transition-all duration-200"
            style={selectedTable
              ? { background: `${AMBER}25`, border: `2px solid ${FG}`, color: FG, boxShadow: '2px 2px 0px 0px var(--brand-shadow)' }
              : { background: 'var(--brand-bg)', border: `2px solid ${BORDER}`, color: MUTED_FG }}
          >
            <LayoutGrid size={14} strokeWidth={2.5} />
            <span>{selectedTable ? `Bàn ${selectedTable.tableNumber?.toUpperCase() || ''}` : 'Không gắn bàn'}</span>
          </button>

          {/* Session timer */}
          {session && sessionTimer && (
            <div className="hidden lg:flex items-center gap-1.5 px-2 xl:px-3 py-2 rounded-xl"
                 style={{ background: `${EMERALD}20`, border: `2px solid ${EMERALD}60` }}>
              <span className="w-1.5 h-1.5 rounded-full animate-pulse shrink-0" style={{ background: EMERALD }} />
              <span className="whitespace-nowrap text-xs font-semibold tabular-nums" style={{ color: '#059669', fontFamily: FONT_BODY }}>
                <span className="hidden xl:inline">Ca: </span>
                <span>{sessionTimer}</span>
              </span>
            </div>
          )}

          {/* Hamburger for admin navigation */}
          {user?.role === 'ADMIN' && (
            <div className="relative">
              <button
                onClick={() => setShowHamburger(!showHamburger)}
                aria-label="Menu quản lý" aria-expanded={showHamburger}
                className="p-2 rounded-xl transition-all duration-200"
                style={{ border: `2px solid ${BORDER}`, color: MUTED_FG, background: 'var(--brand-bg)' }}
                onMouseEnter={e => { e.currentTarget.style.background = 'var(--brand-muted)'; e.currentTarget.style.color = FG; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'var(--brand-bg)'; e.currentTarget.style.color = MUTED_FG; }}
              >
                <svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor">
                  <rect x="2" y="4" width="16" height="2" rx="1"/>
                  <rect x="2" y="9" width="16" height="2" rx="1"/>
                  <rect x="2" y="14" width="16" height="2" rx="1"/>
                </svg>
              </button>

              {showHamburger && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowHamburger(false)} />
                  <div className="absolute right-0 top-12 z-50 w-56 max-h-[calc(100dvh-6rem)] rounded-2xl py-2 overflow-y-auto"
                       style={{ background: 'var(--brand-card)', border: `2px solid ${BORDER}`, boxShadow: '6px 6px 0px 0px var(--brand-shadow)' }}>
                    <div className="px-4 py-2 border-b" style={{ borderColor: BORDER }}>
                      <p className="text-xs font-bold uppercase tracking-wider" style={{ color: MUTED_FG }}>Quản lý</p>
                    </div>
                    {[
                      { href: '/backend?ai=1', label: 'Trợ lý AI', Icon: Sparkles },
                      { href: '/backend/ai-settings', label: 'Cài đặt AI', Icon: Settings },
                    ].map(({ href, label, Icon }) => (
                      <a key={href} href={href} target="_blank" rel="noopener noreferrer"
                        onClick={() => setShowHamburger(false)}
                        className="flex min-h-11 items-center gap-3 px-4 text-sm font-semibold text-violet-800 hover:bg-violet-50">
                        <Icon size={15} strokeWidth={2.5} aria-hidden="true" />{label}
                        <span className="sr-only"> (mở thẻ mới)</span>
                      </a>
                    ))}
                    {[
                      { path: '/backend',           label: 'Tổng quan',      Icon: LayoutDashboard, color: ACCENT },
                      { path: '/backend/products',   label: 'Sản phẩm',       Icon: UtensilsCrossed, color: PINK },
                      { path: '/backend/categories', label: 'Danh mục',     Icon: Tag,             color: AMBER },
                      { path: '/backend/tables',     label: 'Sơ đồ bàn', Icon: LayoutGrid,      color: ACCENT },
                      { path: '/backend/coupons',    label: 'Mã giảm giá',        Icon: Ticket,          color: PINK },
                      { path: '/backend/reports',    label: 'Báo cáo',        Icon: BarChart3,       color: EMERALD },
                    ].map(({ path, label, Icon: NavIcon, color }) => (
                      <button key={path}
                        onClick={() => { navigate(path); setShowHamburger(false); }}
                        className="w-full text-left px-4 py-2.5 text-sm font-semibold flex items-center gap-3 transition-all duration-150"
                        style={{ color: FG }}
                        onMouseEnter={e => { e.currentTarget.style.background = 'var(--brand-bg)'; }}
                        onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                      >
                        <NavIcon size={14} strokeWidth={2.5} color={color} />{label}
                      </button>
                    ))}
                    <div className="border-t mt-1" style={{ borderColor: BORDER }}>
                      <button onClick={() => { navigate('/kitchen'); setShowHamburger(false); }}
                        className="w-full text-left px-4 py-2.5 text-sm font-semibold flex items-center gap-3 transition"
                        style={{ color: FG }}
                        onMouseEnter={e => e.currentTarget.style.background = 'var(--brand-bg)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                        <ChefHat size={14} strokeWidth={2.5} color={EMERALD} /> Màn hình pha chế
                      </button>
                    </div>
                    <div className="border-t mt-1" style={{ borderColor: BORDER }}>
                      <button onClick={openCloseConfirm}
                        className="w-full text-left px-4 py-2.5 text-sm font-semibold flex items-center gap-3 transition"
                        style={{ color: '#D97706' }}
                        onMouseEnter={e => e.currentTarget.style.background = '#FFFBEB'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                        <Lock size={14} strokeWidth={2.5} /> Đóng ca
                      </button>
                      <button onClick={handleLogout}
                        className="w-full text-left px-4 py-2.5 text-sm font-semibold flex items-center gap-3 transition"
                        style={{ color: '#EF4444' }}
                        onMouseEnter={e => e.currentTarget.style.background = '#FEF2F2'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                        <LogOut size={14} strokeWidth={2.5} /> Đăng xuất
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Avatar dropdown */}
          <div className="relative">
            <button
              onClick={() => setMenuOpen(o => !o)}
              aria-label="Menu tài khoản" aria-expanded={menuOpen}
              className="w-9 h-9 rounded-full text-white text-sm font-bold flex items-center justify-center border-2 border-[var(--brand-fg)] transition"
              style={{ background: ACCENT, boxShadow: '2px 2px 0px 0px var(--brand-shadow)', fontFamily: FONT_HEADING }}
            >
              {user?.name?.[0]?.toUpperCase()}
            </button>

            {menuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 top-11 w-56 rounded-2xl z-50 py-2 max-h-[75dvh] overflow-auto"
                     style={{ background: 'var(--brand-card)', border: `2px solid ${BORDER}`, boxShadow: '6px 6px 0px 0px var(--brand-shadow)' }}>
                  <ThemeToggle />
                  <div className="px-4 py-3 border-b" style={{ borderColor: BORDER }}>
                    <div className="text-sm font-bold" style={{ color: FG, fontFamily: FONT_HEADING }}>{user?.name}</div>
                    <div className="text-xs" style={{ color: MUTED_FG }}>{roleLabel(user?.role)}</div>
                    {session && (
                      <div className="text-xs mt-1 flex items-center gap-1" style={{ color: '#059669' }}>
                        <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />
                        Đã mở ca · {sessionTimer}
                      </div>
                    )}
                  </div>
                  {user?.role === 'ADMIN' && (
                    <button onClick={() => { navigate('/backend'); setMenuOpen(false); }}
                      className="w-full text-left px-4 py-2.5 text-sm font-semibold flex items-center gap-2 transition"
                      style={{ color: FG }}
                      onMouseEnter={e => e.currentTarget.style.background = 'var(--brand-bg)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                      <Settings size={14} strokeWidth={2.5} color={ACCENT} /> Quản lý
                    </button>
                  )}
                  <button onClick={() => { navigate('/kitchen'); setMenuOpen(false); }}
                    className="w-full text-left px-4 py-2.5 text-sm font-semibold flex items-center gap-2 transition"
                    style={{ color: FG }}
                    onMouseEnter={e => e.currentTarget.style.background = 'var(--brand-bg)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                    <ChefHat size={14} strokeWidth={2.5} color={EMERALD} /> Màn hình pha chế
                  </button>
                  <button onClick={() => { navigate('/service'); setMenuOpen(false); }}
                    className="w-full text-left px-4 py-2.5 text-sm font-semibold flex items-center gap-2 transition"
                    style={{ color: FG }}
                    onMouseEnter={e => e.currentTarget.style.background = 'var(--brand-bg)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                    <UtensilsCrossed size={14} strokeWidth={2.5} color="#059669" /> Màn hình phục vụ
                  </button>
                  <div className="border-t mt-1" style={{ borderColor: BORDER }} />
                  <button onClick={openCloseConfirm}
                    className="w-full text-left px-4 py-2.5 text-sm font-semibold flex items-center gap-2 transition"
                    style={{ color: '#D97706' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#FFFBEB'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                    <Lock size={14} strokeWidth={2.5} /> Đóng ca
                  </button>
                  <button onClick={handleLogout}
                    className="w-full text-left px-4 py-2.5 text-sm font-semibold flex items-center gap-2 transition"
                    style={{ color: '#EF4444' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#FEF2F2'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                    <LogOut size={14} strokeWidth={2.5} /> Đăng xuất
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ── Content Area ── */}
      <main className="flex-1 overflow-hidden" style={{ background: BG }}>
        {currentView === 'order' && (
          <OrderView
            table={selectedTable}
            session={session}
            existingOrder={currentOrder}
            initialOrder={currentOrder}
            onOrderComplete={handleOrderComplete}
            onOrderUpdate={setCurrentOrder}
          />
        )}
        {currentView === 'orders-list' && <OrdersList session={session} />}
        {currentView === 'customers' && <CustomerManagement />}
        {currentView === 'table-view' && (
          <div className="h-full p-6 overflow-hidden bg-[var(--brand-bg)]">
            <FloorPopup
              onSelect={handleTableSelect}
              onNoTable={handleNoTable}
              isInline={true}
            />
          </div>
        )}
        {currentView === 'welcome' && (
          <div className="h-full flex flex-col overflow-y-auto" style={{ background: 'var(--brand-bg)' }}>

            {/* ── Welcome Header Card ── */}
            <div
              className="px-8 py-5 flex items-center justify-between shrink-0 border-2 border-[var(--brand-fg)] rounded-2xl mx-6 mt-6 bg-white animate-fadeIn"
              style={{ boxShadow: 'var(--pop-shadow)' }}
            >
              <div className="flex items-center gap-4">
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center border-2 border-[var(--brand-fg)] shrink-0"
                  style={{ background: ACCENT, boxShadow: 'var(--pop-shadow-sm)' }}
                >
                  <Coffee size={20} strokeWidth={2.5} color="#fff" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-[color:var(--brand-fg)] leading-tight font-outfit">
                    Chào {user?.name || 'bạn'}
                  </h2>
                  <p className="text-xs text-slate-500 font-semibold mt-0.5 font-jakarta">
                    {new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                  </p>
                </div>
              </div>
              {session && (
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border-2 border-[var(--brand-fg)] bg-[#ECFDF5]" style={{ boxShadow: '2px 2px 0px 0px var(--brand-shadow)' }}>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-xs font-black text-emerald-600 font-outfit">ĐÃ MỞ CA</span>
                  {sessionTimer && <span className="text-xs text-slate-500 font-semibold font-jakarta">· {sessionTimer}</span>}
                </div>
              )}
            </div>

            {/* ── Stats Row ── */}
            <div className="px-6 py-4 grid grid-cols-2 sm:grid-cols-4 gap-4 shrink-0">
              {[
                {
                  label: "Đơn hàng hôm nay",
                  value: dashStats?.totalOrders ?? dashStats?.ordersCount ?? '—',
                  icon: Package,
                  color: ACCENT,
                  bg: 'var(--brand-tint)',
                },
                {
                  label: "Doanh thu hôm nay",
                  value: (dashStats?.revenue ?? dashStats?.totalRevenue) != null ? formatVND(dashStats.revenue ?? dashStats.totalRevenue) : '—',
                  icon: Coins,
                  color: '#059669',
                  bg: '#D1FAE5',
                },
                {
                  label: 'Giá trị đơn trung bình',
                  value: dashStats?.avgOrderValue != null ? formatVND(dashStats.avgOrderValue) : '—',
                  icon: TrendingUp,
                  color: '#D97706',
                  bg: '#FEF3C7',
                },
                {
                  label: 'Thời gian mở ca',
                  value: sessionTimer || '—',
                  icon: Clock,
                  color: '#0EA5E9',
                  bg: '#E0F2FE',
                },
              ].map(({ label, value, icon: Icon, color, bg }) => (
                <div
                  key={label}
                  className="bg-white rounded-2xl px-4 py-3 flex items-center gap-3 border-2 border-[var(--brand-fg)] transition-all duration-200 hover:-translate-y-0.5"
                  style={{ boxShadow: 'var(--pop-shadow-sm)' }}
                >
                  <div className="w-9 h-9 rounded-lg flex items-center justify-center border-2 border-[var(--brand-fg)] shrink-0" style={{ background: bg }}>
                    <Icon size={17} strokeWidth={2.5} color={color} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-lg font-black truncate font-outfit" style={{ color: '#0F172A', lineHeight: 1.1 }}>{value}</div>
                    <div className="text-[10px] font-bold uppercase tracking-wider mt-0.5 truncate font-jakarta" style={{ color: 'var(--brand-subtle)' }}>{label}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* ── Main 2-column layout ── */}
            <div className="flex-1 px-6 pb-6 grid grid-cols-1 lg:grid-cols-3 gap-4 min-h-0">

              {/* LEFT: Action Cards (2/3 width) */}
              <div className="lg:col-span-2 flex flex-col gap-4">

                {/* Label */}
                <p className="text-[10px] font-black uppercase tracking-widest font-outfit" style={{ color: 'var(--brand-subtle)' }}>Tạo đơn</p>

                {/* 2 hero cards side by side */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1" style={{ minHeight: 0 }}>

                  {/* Dine-In */}
                  <button
                    onClick={() => setView('table-view')}
                    className="relative overflow-hidden rounded-2xl p-6 text-left group transition-all duration-200 hover:rotate-[-0.5deg] hover:scale-[1.01] active:translate-x-[2px] active:translate-y-[2px] border-2 border-[var(--brand-fg)]"
                    style={{
                      background: 'var(--brand-accent)',
                      boxShadow: 'var(--pop-shadow)',
                      minHeight: 180,
                    }}
                  >
                    {/* Pattern fill on background */}
                    <div className="absolute inset-0 opacity-15 dot-grid pointer-events-none" />
                    {/* BG icon */}
                    <div className="absolute -right-3 -bottom-3 opacity-[0.12] pointer-events-none">
                      <LayoutGrid size={110} strokeWidth={1} color="#fff" />
                    </div>
                    <div className="relative z-10 flex flex-col justify-between h-full">
                      <div>
                        <div className="w-10 h-10 rounded-xl flex items-center justify-center border-2 border-[var(--brand-fg)] mb-4 bg-white" style={{ boxShadow: '2px 2px 0px 0px var(--brand-shadow)' }}>
                          <LayoutGrid size={18} strokeWidth={2.5} style={{ color: 'var(--brand-link)' }} />
                        </div>
                        <h3 className="text-lg font-black text-white font-outfit">Đơn tại bàn</h3>
                        <p className="text-xs mt-1 leading-relaxed text-violet-100 font-jakarta">Chọn bàn trên sơ đồ để ghi món cho khách.</p>
                      </div>
                      <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-black rounded-xl px-3.5 py-2 transition-colors bg-white border-2 border-[var(--brand-fg)] text-slate-800" style={{ boxShadow: '2px 2px 0px 0px var(--brand-shadow)' }}>
                        <span>Mở sơ đồ bàn</span>
                        <ChevronRight size={13} strokeWidth={3} />
                      </div>
                    </div>
                  </button>

                  {/* Takeaway */}
                  <button
                    onClick={handleNoTable}
                    className="relative overflow-hidden rounded-2xl p-6 text-left group transition-all duration-200 hover:rotate-[0.5deg] hover:scale-[1.01] active:translate-x-[2px] active:translate-y-[2px] border-2 border-[var(--brand-fg)]"
                    style={{
                      background: 'var(--brand-quaternary)',
                      boxShadow: 'var(--pop-shadow)',
                      minHeight: 180,
                    }}
                  >
                    <div className="absolute inset-0 opacity-15 dot-grid pointer-events-none" />
                    <div className="absolute -right-3 -bottom-3 opacity-[0.12] pointer-events-none">
                      <ShoppingBag size={110} strokeWidth={1} color="var(--brand-fg)" />
                    </div>
                    <div className="relative z-10 flex flex-col justify-between h-full">
                      <div>
                        <div className="w-10 h-10 rounded-xl flex items-center justify-center border-2 border-[var(--brand-fg)] mb-4 bg-white" style={{ boxShadow: '2px 2px 0px 0px var(--brand-shadow)' }}>
                          <ShoppingBag size={18} strokeWidth={2.5} style={{ color: 'var(--brand-quaternary)' }} />
                        </div>
                        <h3 className="text-lg font-black text-slate-800 font-outfit">Mang đi / tại quầy</h3>
                        <p className="text-xs mt-1 leading-relaxed text-[#064E3B] font-jakarta">Tạo đơn cho khách tại quầy hoặc đặt qua điện thoại.</p>
                      </div>
                      <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-black rounded-xl px-3.5 py-2 transition-colors bg-white border-2 border-[var(--brand-fg)] text-slate-800" style={{ boxShadow: '2px 2px 0px 0px var(--brand-shadow)' }}>
                        <span>Tạo đơn</span>
                        <ChevronRight size={13} strokeWidth={3} />
                      </div>
                    </div>
                  </button>
                </div>

                {/* Label */}
                <p className="text-[10px] font-black uppercase tracking-widest font-outfit" style={{ color: 'var(--brand-subtle)' }}>Quản lý</p>

                {/* 3 utility cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { label: 'Đơn đang xử lý', sub: 'Xem và hoàn tất đơn', Icon: ClipboardList, color: '#DB2777', bg: '#FDF2F8', onClick: () => setView('orders-list') },
                    { label: 'Khách hàng', sub: 'Hồ sơ và lịch sử khách hàng', Icon: UserCircle, color: '#2563EB', bg: '#EFF6FF', onClick: () => setView('customers') },
                    { label: 'Màn hình pha chế', sub: 'Phiếu pha chế và món đang chờ', Icon: ChefHat, color: '#EA580C', bg: '#FFF7ED', onClick: () => navigate('/kitchen') },
                  ].map(({ label, sub, Icon, color, bg, onClick }) => (
                    <button
                      key={label}
                      onClick={onClick}
                      className="bg-white rounded-2xl p-4 text-left group transition-all duration-200 border-2 border-[var(--brand-fg)] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5"
                      style={{ boxShadow: 'var(--pop-shadow-sm)' }}
                      onMouseEnter={e => { e.currentTarget.style.boxShadow = 'var(--pop-shadow)'; }}
                      onMouseLeave={e => { e.currentTarget.style.boxShadow = 'var(--pop-shadow-sm)'; }}
                    >
                      <div className="w-9 h-9 rounded-lg flex items-center justify-center border-2 border-[var(--brand-fg)] mb-2.5 shrink-0" style={{ background: bg }}>
                        <Icon size={17} strokeWidth={2.5} color={color} />
                      </div>
                      <p className="text-sm font-extrabold text-slate-800 font-outfit">{label}</p>
                      <p className="text-[10px] text-slate-400 font-bold font-jakarta mt-0.5 leading-tight">{sub}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* RIGHT: Thông tin ca Panel (1/3 width) */}
              <div className="flex flex-col gap-4">
                <p className="text-[10px] font-black uppercase tracking-widest font-outfit" style={{ color: 'var(--brand-subtle)' }}>Thông tin ca</p>

                {/* Session card */}
                <div className="bg-white rounded-2xl overflow-hidden flex-1 border-2 border-[var(--brand-fg)] flex flex-col" style={{ boxShadow: 'var(--pop-shadow)' }}>
                  {/* Card header */}
                  <div className="px-5 py-4 border-b-2 border-[var(--brand-fg)] bg-[var(--brand-bg)]">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center border-2 border-[var(--brand-fg)]" style={{ background: ACCENT }}>
                        <Activity size={14} strokeWidth={2.5} color="#fff" />
                      </div>
                      <div>
                        <p className="text-sm font-extrabold text-slate-800 font-outfit">Ca hiện tại</p>
                        <p className="text-[10px] font-semibold font-jakarta" style={{ color: 'var(--brand-muted-fg)' }}>Thu ngân · {roleLabel(user?.role)}</p>
                      </div>
                    </div>
                  </div>

                  {/* Session detail rows */}
                  <div className="px-5 py-4 space-y-3 flex-1 overflow-y-auto">
                    {[
                      { label: 'Người mở ca', value: user?.name || '—' },
                      { label: 'Mở lúc', value: session?.openedAt ? new Date(session.openedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '—' },
                      { label: 'Thời gian mở ca', value: sessionTimer || '—' },
                      { label: 'Đơn hàng hôm nay', value: dashStats?.totalOrders ?? dashStats?.ordersCount ?? '—' },
                      { label: 'Doanh thu hôm nay', value: (dashStats?.revenue ?? dashStats?.totalRevenue) != null ? formatVND(dashStats.revenue ?? dashStats.totalRevenue) : '—' },
                    ].map(({ label, value }) => (
                      <div key={label} className="flex items-center justify-between pb-1.5 border-b border-slate-100 last:border-0 last:pb-0">
                        <span className="text-xs font-semibold font-jakarta" style={{ color: 'var(--brand-subtle)' }}>{label}</span>
                        <span className="text-xs font-extrabold text-slate-800 font-outfit">{value}</span>
                      </div>
                    ))}
                  </div>

                  {/* Status badge */}
                  <div className="px-5 pb-4">
                    <div className="w-full rounded-xl py-2 flex items-center justify-center gap-2 border-2 border-[var(--brand-fg)] bg-[#ECFDF5]" style={{ boxShadow: '2px 2px 0px 0px var(--brand-shadow)' }}>
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      <span className="text-xs font-black text-emerald-600 font-outfit">ĐANG MỞ CA</span>
                    </div>
                  </div>

                  <div className="border-t-2 border-[var(--brand-fg)] px-5 py-4 space-y-2 bg-[var(--brand-bg)]">
                    {user?.role === 'ADMIN' && (
                      <button
                        onClick={() => navigate('/backend')}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-black border-2 border-[var(--brand-fg)] bg-white transition hover:-translate-y-0.5 active:translate-y-0.5 font-outfit text-slate-800"
                        style={{ boxShadow: '2px 2px 0px 0px var(--brand-shadow)' }}
                      >
                        <LayoutDashboard size={14} strokeWidth={2.5} color={ACCENT} /> Tổng quan quản lý
                      </button>
                    )}
                    <button
                      onClick={openCloseConfirm}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-black border-2 border-[var(--brand-fg)] bg-[#FEF3C7] transition hover:-translate-y-0.5 active:translate-y-0.5 font-outfit text-slate-800"
                      style={{ boxShadow: '2px 2px 0px 0px var(--brand-shadow)' }}
                    >
                      <Lock size={14} strokeWidth={2.5} color="#D97706" /> Đóng ca
                    </button>
                    <button
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-black border-2 border-[var(--brand-fg)] bg-[#FEE2E2] transition hover:-translate-y-0.5 active:translate-y-0.5 font-outfit text-red-700"
                      style={{ boxShadow: '2px 2px 0px 0px var(--brand-shadow)' }}
                    >
                      <LogOut size={14} strokeWidth={2.5} color="#EF4444" /> Đăng xuất
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ── Global Mobile Tab Bar ── */}
      <nav className="lg:hidden shrink-0 h-16 border-t-2 border-[var(--brand-fg)] bg-white flex items-center justify-around z-35 w-full"
           style={{ boxShadow: '0 -2px 10px rgba(0,0,0,0.05)' }}>
        {tabs.map(tab => {
          const TabIcon = tab.Icon;
          const active = showFloorPopup ? tab.id === 'table-view' : currentView === tab.id;
          const accent = TAB_ACCENTS[tab.id] || ACCENT;
          return (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              type="button"
              className="flex-1 h-full flex flex-col items-center justify-center gap-1 font-bold text-[10px] transition-all"
              style={{
                color: active ? accent : MUTED_FG,
                fontFamily: FONT_HEADING,
              }}
            >
              <div className="relative">
                <TabIcon size={18} strokeWidth={active ? 3 : 2.5} />
                {tab.id === 'order' && draftCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 w-4 h-4 rounded-full bg-pink-500 text-[9px] font-black text-white flex items-center justify-center border border-slate-800"
                        style={{ boxShadow: '1px 1px 0px 0px var(--brand-shadow)' }}>
                    {draftCount}
                  </span>
                )}
              </div>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* ── Floor Popup ── */}
      {showFloorPopup && (
        <FloorPopup onSelect={handleTableSelect} onNoTable={handleNoTable} onClose={() => setShowFloorPopup(false)} />
      )}

      {/* ── Close Session Confirm ── */}
      <ConfirmDialog
        isOpen={showCloseConfirm}
        onClose={() => setShowCloseConfirm(false)}
        onConfirm={handleCloseSession}
        loading={closeLoading}
        title="Đóng ca?"
        icon={<Lock size={18} strokeWidth={2.5} />}
        confirmLabel="Đóng ca"
        confirmClass="bg-yellow-500 hover:bg-yellow-600"
        message={
          draftCount > 0
            ? `Ca hiện tại sẽ kết thúc và ${draftCount} đơn nháp sẽ bị bỏ.`
            : 'Ca bán hàng hiện tại sẽ kết thúc và hệ thống sẽ tạo bản tổng kết ca.'
        }
      />

      <SessionSummaryModal
        isOpen={showSummaryModal}
        onClose={handleLogout}
        summary={closingSummary}
        session={closedSession}
      />
    </div>
  );
}
