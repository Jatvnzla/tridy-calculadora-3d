import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, RefreshCw, ShieldCheck } from 'lucide-react';
import { isSupabaseConfigured } from './lib/supabase.js';
import { AppProvider, useApp } from './context/AppProvider.jsx';
import Layout from './components/Layout.jsx';
import { Button, EmptyState } from './components/ui.jsx';
import LoginPage from './pages/LoginPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import OrdersPage from './pages/OrdersPage.jsx';
import OrderDetailPage from './pages/OrderDetailPage.jsx';
import QuotesPage from './pages/QuotesPage.jsx';
import QuoteBuilderPage from './pages/QuoteBuilderPage.jsx';
import QuoteDetailPage from './pages/QuoteDetailPage.jsx';
import CatalogPage from './pages/CatalogPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import RequestsPage from './pages/RequestsPage.jsx';
import ClientPortalPage from './pages/ClientPortalPage.jsx';
import ClientTrackingPage from './pages/ClientTrackingPage.jsx';
import logoUrl from './assets/logo.webp';

function parseHash() {
  const hash = window.location.hash.replace(/^#/, '');
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  const publicPath = pathname === '/cliente' || pathname.startsWith('/cliente/');
  const raw = hash || (publicPath ? `${pathname}${window.location.search}` : '/');
  const [rawPath, rawQuery = ''] = raw.split('?');
  let path = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  if (path.length > 1) path = path.replace(/\/+$/, '') || '/';
  const query = Object.fromEntries(new URLSearchParams(rawQuery));
  return { path, query, raw };
}

function Splash({ label = 'Cargando tu taller…' }) {
  return (
    <div className="splash">
      <img src={logoUrl} alt="" className="splash-logo" />
      <span className="splash-brand">TRiDY</span>
      <span className="splash-loader" aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}

function SetupScreen() {
  return (
    <div className="setup-screen">
      <div className="setup-card">
        <img src={logoUrl} alt="" className="setup-logo" />
        <span className="eyebrow">Configuración pendiente</span>
        <h1>Conecta tu proyecto de Supabase</h1>
        <p>
          La app está lista, pero todavía faltan las credenciales públicas del proyecto. Crea un archivo{' '}
          <code>.env.local</code> en la raíz con:
        </p>
        <pre>{`VITE_SUPABASE_URL=https://tu-proyecto.supabase.co\nVITE_SUPABASE_ANON_KEY=tu-clave-publica-anon`}</pre>
        <p className="muted">
          Usa solo la clave pública <strong>anon / publishable</strong>. Nunca la clave <code>service_role</code>.
        </p>
      </div>
    </div>
  );
}

function AccessDenied({ user, onSignOut }) {
  return (
    <div className="setup-screen">
      <div className="setup-card">
        <span className="status-orb status-orb-warn" aria-hidden="true">
          <ShieldCheck size={26} />
        </span>
        <span className="eyebrow">Acceso restringido</span>
        <h1>Esta cuenta aún no está autorizada</h1>
        <p>
          Iniciaste sesión como <strong>{user?.email}</strong>, pero ese correo no está en la lista de miembros del
          taller. Pide al administrador que agregue tu correo a <code>app_members</code>.
        </p>
        <Button variant="secondary" onClick={onSignOut}>
          Cerrar sesión y probar otra cuenta
        </Button>
      </div>
    </div>
  );
}

function LoadError({ message, onRetry, onSignOut }) {
  const [busy, setBusy] = useState(false);
  async function retry() {
    setBusy(true);
    try {
      await onRetry();
    } catch {
      // El provider ya actualizó el mensaje de error.
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="setup-screen">
      <div className="setup-card">
        <span className="status-orb status-orb-danger" aria-hidden="true">
          <AlertTriangle size={26} />
        </span>
        <span className="eyebrow">No se pudo cargar</span>
        <h1>Algo salió mal al conectar con tu taller</h1>
        <p className="setup-error">{message || 'Ocurrió un error inesperado.'}</p>
        <div className="setup-actions">
          <Button variant="primary" icon={RefreshCw} onClick={retry} loading={busy}>
            Reintentar
          </Button>
          <Button variant="ghost" onClick={onSignOut}>
            Cerrar sesión
          </Button>
        </div>
      </div>
    </div>
  );
}

function ToastStack() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => {
        const Icon = toast.tone === 'error' ? AlertTriangle : toast.tone === 'info' ? Info : CheckCircle2;
        return (
          <button
            key={toast.id}
            type="button"
            className={`toast toast-${toast.tone}`}
            onClick={() => dismissToast(toast.id)}
          >
            <Icon size={18} aria-hidden="true" />
            <span>{toast.message}</span>
          </button>
        );
      })}
    </div>
  );
}

function AppInner() {
  const { authLoading, session, access, dataError, refreshWorkspace, signOut, user } = useApp();
  const [route, setRoute] = useState(parseHash);
  const navGuardRef = useRef(null);

  const registerNavGuard = useCallback((fn) => {
    navGuardRef.current = fn;
  }, []);

  const navigate = useCallback((target, { replace = false } = {}) => {
    const normalized = target.startsWith('/') ? target : `/${target}`;
    const currentParsed = parseHash();
    const current = currentParsed.raw === '/' ? '/' : `/${currentParsed.raw}`;
    if (normalized === current) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (navGuardRef.current && navGuardRef.current(normalized) === false) return;
    if (replace) {
      window.history.replaceState(null, '', `#${normalized}`);
      setRoute(parseHash());
    } else {
      window.location.hash = normalized;
    }
  }, []);

  useEffect(() => {
    function onHashChange() {
      setRoute(parseHash());
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [route.path, route.raw]);

  if (route.path === '/cliente' || route.path.startsWith('/cliente/')) {
    const trackingMatch = route.path.match(/^\/cliente\/estado\/([^/]+)$/);
    return (
      <>
        {route.path === '/cliente' ? (
          <ClientPortalPage />
        ) : (
          <ClientTrackingPage token={trackingMatch ? trackingMatch[1] : ''} />
        )}
        <ToastStack />
      </>
    );
  }

  if (authLoading) return <Splash label="Iniciando sesión…" />;
  if (!session) return <LoginPage />;
  if (access === 'checking') return <Splash label="Verificando tu acceso…" />;
  if (access === 'denied') return <AccessDenied user={user} onSignOut={signOut} />;
  if (access === 'error') {
    return <LoadError message={dataError} onRetry={() => refreshWorkspace()} onSignOut={signOut} />;
  }

  const openNewQuote = () => navigate('/cotizaciones/nueva');
  const quoteEditMatch = route.path.match(/^\/cotizaciones\/([^/]+)\/editar$/);
  const quoteMatch = route.path.match(/^\/cotizaciones\/([^/]+)$/);
  const orderMatch = route.path.match(/^\/pedidos\/([^/]+)$/);
  let page;
  if (route.path === '/') {
    page = <QuotesPage onNavigate={navigate} onNewQuote={openNewQuote} />;
  } else if (route.path === '/cotizaciones/nueva') {
    page = (
      <QuoteBuilderPage
        key="nueva"
        quoteId={null}
        onNavigate={navigate}
        registerNavGuard={registerNavGuard}
      />
    );
  } else if (quoteEditMatch) {
    const id = decodeURIComponent(quoteEditMatch[1]);
    page = (
      <QuoteBuilderPage
        key={`editar-${id}`}
        quoteId={id}
        onNavigate={navigate}
        registerNavGuard={registerNavGuard}
      />
    );
  } else if (quoteMatch) {
    page = <QuoteDetailPage key={quoteMatch[1]} quoteId={decodeURIComponent(quoteMatch[1])} onNavigate={navigate} />;
  } else if (route.path === '/pedidos') {
    page = <DashboardPage onNavigate={navigate} onNewQuote={openNewQuote} />;
  } else if (route.path === '/pedidos/lista') {
    page = <OrdersPage key={route.raw} onNavigate={navigate} onNewQuote={openNewQuote} query={route.query} />;
  } else if (orderMatch) {
    const id = decodeURIComponent(orderMatch[1]);
    page = (
      <OrderDetailPage
        key={id}
        orderId={id}
        onNavigate={navigate}
        registerNavGuard={registerNavGuard}
      />
    );
  } else if (route.path === '/catalogo') {
    page = <CatalogPage />;
  } else if (route.path === '/solicitudes') {
    page = <RequestsPage onNavigate={navigate} />;
  } else if (route.path === '/ajustes') {
    page = <SettingsPage />;
  } else {
    page = (
      <div className="page">
        <section className="card">
          <EmptyState
            icon={AlertTriangle}
            title="Página no encontrada"
            text="La dirección que abriste no existe dentro de la app."
            action={
              <Button variant="primary" onClick={() => navigate('/')}>
                Ir al panel
              </Button>
            }
          />
        </section>
      </div>
    );
  }

  return (
    <>
      <Layout route={route.path} onNavigate={navigate} onNewQuote={openNewQuote}>
        {page}
      </Layout>
      <ToastStack />
    </>
  );
}

export default function App() {
  if (!isSupabaseConfigured) return <SetupScreen />;
  return (
    <AppProvider>
      <AppInner />
    </AppProvider>
  );
}
