import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { useAuthStore } from './store/authStore';
import Login from './views/Login';
import Signup from './views/Signup';
import BackendLayout from './components/layout/BackendLayout';
import Dashboard from './views/backend/Dashboard';
import Products from './views/backend/Products';
import Categories from './views/backend/Categories';
import PaymentMethods from './views/backend/PaymentMethods';
import Tables from './views/backend/Tables';
import Coupons from './views/backend/Coupons';
import Users from './views/backend/Users';
import Reports from './views/backend/Reports';
import PosTerminal from './views/pos/PosTerminal';
import KitchenDisplay from './views/kitchen/KitchenDisplay';
import ServiceDisplay from './views/service/ServiceDisplay';
import ErrorBoundary from './components/ui/ErrorBoundary';

const AiSettings = lazy(() => import('./components/ai/AiSettings'));
const Inventory = lazy(() => import('./views/backend/Inventory'));

/* ── Splash shown while localStorage is being read ───────── */
function HydrationSplash() {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--brand-bg)',
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 14,
          background: '#804623',
          border: '2px solid var(--brand-fg)',
          boxShadow: '4px 4px 0px 0px var(--brand-shadow)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 22,
        }}
      >
        ☕
      </div>
    </div>
  );
}

/* ── Guards ────────────────────────────────────────────────── */

// Requires user to be logged in as ADMIN
function AdminGuard({ children }) {
  const { user, _hydrated } = useAuthStore();
  if (!_hydrated) return <HydrationSplash />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'ADMIN') return <Navigate to="/pos" replace />;
  return children;
}

function WaiterGuard({ children }) {
  const { user, _hydrated } = useAuthStore();
  if (!_hydrated) return <HydrationSplash />;
  if (!user) return <Navigate to="/login" replace />;
  if (!['WAITER', 'ADMIN', 'EMPLOYEE'].includes(user.role)) return <Navigate to="/pos" replace />;
  return children;
}

function KitchenGuard({ children }) {
  const { user, _hydrated } = useAuthStore();
  if (!_hydrated) return <HydrationSplash />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'WAITER') return <Navigate to="/service" replace />;
  return children;
}

function PosGuard({ children }) {
  const { user, _hydrated } = useAuthStore();
  if (!_hydrated) return <HydrationSplash />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'WAITER') return <Navigate to="/service" replace />;
  return children;
}

// Prevents logged-in users from seeing /login or /signup
function GuestGuard({ children }) {
  const { user, _hydrated } = useAuthStore();
  if (!_hydrated) return <HydrationSplash />;
  if (user) {
    if (user.role === 'ADMIN') return <Navigate to="/backend" replace />;
    if (user.role === 'WAITER') return <Navigate to="/service" replace />;
    return <Navigate to="/pos" replace />;
  }
  return children;
}

function Intro() {
  useEffect(() => { window.location.replace("/intro/index.html"); }, []);
  return <a href="/intro/index.html">Mở SmartCoffee</a>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Toaster
          position="bottom-center"
          containerStyle={{ bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}
          toastOptions={{ duration: 3000, style: { pointerEvents: 'none' } }}
        />
        <Routes>
          <Route path="/login" element={<GuestGuard><Login /></GuestGuard>} />
          <Route path="/signup" element={<GuestGuard><Signup /></GuestGuard>} />
          <Route path="/kitchen" element={<KitchenGuard><KitchenDisplay /></KitchenGuard>} />
          <Route path="/service" element={<WaiterGuard><ServiceDisplay /></WaiterGuard>} />

          <Route path="/pos" element={<PosGuard><PosTerminal /></PosGuard>} />
          <Route path="/backend" element={<AdminGuard><BackendLayout /></AdminGuard>}>
            <Route index element={<Dashboard />} />
            <Route path="products" element={<Products />} />
            <Route path="categories" element={<Categories />} />
            <Route path="payment-methods" element={<PaymentMethods />} />
            <Route path="tables" element={<Tables />} />
            <Route path="coupons" element={<Coupons />} />
            <Route path="users" element={<Users />} />
            <Route path="reports" element={<Reports />} />
            <Route path="inventory" element={<Suspense fallback={<p role="status">Đang tải quản lý kho…</p>}><Inventory /></Suspense>} />
            <Route path="ai-settings" element={<Suspense fallback={<p role="status">Đang tải cài đặt AI…</p>}><AiSettings /></Suspense>} />
          </Route>
          <Route path="/" element={<Intro />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
