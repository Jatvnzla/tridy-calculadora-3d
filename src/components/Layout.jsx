import { Boxes, ClipboardList, FileText, Inbox, LogOut, Plus, Settings2 } from 'lucide-react';
import { useApp } from '../context/AppProvider.jsx';
import { initials } from '../lib/format.js';
import defaultLogoUrl from '../assets/logo.webp';
import { IconButton } from './ui.jsx';

const NAV_ITEMS = [
  { id: 'cotizaciones', path: '/', label: 'Cotizaciones', icon: FileText },
  { id: 'solicitudes', path: '/solicitudes', label: 'Solicitudes', icon: Inbox },
  { id: 'pedidos', path: '/pedidos', label: 'Pedidos', icon: ClipboardList },
  { id: 'catalogo', path: '/catalogo', label: 'Catálogo', icon: Boxes },
  { id: 'ajustes', path: '/ajustes', label: 'Ajustes', icon: Settings2 },
];

export function sectionFromRoute(route) {
  if (route.startsWith('/pedidos')) return 'pedidos';
  if (route.startsWith('/cotizaciones')) return 'cotizaciones';
  if (route.startsWith('/solicitudes')) return 'solicitudes';
  if (route.startsWith('/catalogo')) return 'catalogo';
  if (route.startsWith('/ajustes')) return 'ajustes';
  return 'cotizaciones';
}

export default function Layout({ route, onNavigate, onNewQuote, children }) {
  const { brand, member, user, signOut, orders, quotes, publicRequests } = useApp();
  const section = sectionFromRoute(route);
  const logoSrc = brand.logoDataUrl || defaultLogoUrl;
  const displayName = member?.displayName || user?.email?.split('@')[0] || 'Usuario';
  const activeOrders = orders.filter((order) => order.productionStatus !== 'entregado').length;
  const pendingQuotes = quotes.filter((q) => ['borrador', 'enviada'].includes(q.quoteStatus)).length;
  const pendingRequests = publicRequests.filter((request) => request.status === 'pendiente').length;

  function handleSignOut() {
    signOut();
  }

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Navegación principal">
        <button type="button" className="sidebar-brand" onClick={() => onNavigate('/')}>
          <img src={logoSrc} alt="" className="brand-logo" />
          <span className="brand-copy">
            <strong>{brand.name || 'TRiDY'}</strong>
            <small>Gestión de pedidos</small>
          </span>
        </button>

        <button type="button" className="btn btn-primary sidebar-new" onClick={onNewQuote}>
          <Plus size={19} aria-hidden="true" />
          <span>Nueva cotización</span>
        </button>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-link ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => onNavigate(item.path)}
              >
                <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
                <span>{item.label}</span>
                {item.id === 'cotizaciones' && pendingQuotes > 0 ? (
                  <span className="nav-count">{pendingQuotes}</span>
                ) : null}
                {item.id === 'solicitudes' && pendingRequests > 0 ? (
                  <span className="nav-count">{pendingRequests}</span>
                ) : null}
                {item.id === 'pedidos' && activeOrders > 0 ? (
                  <span className="nav-count">{activeOrders}</span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="user-chip">
            <span className="avatar" aria-hidden="true">
              {initials(displayName)}
            </span>
            <span className="user-meta">
              <strong>{displayName}</strong>
              <small>{member?.role === 'owner' ? 'Propietario' : 'Equipo TRiDY'}</small>
            </span>
            <IconButton label="Cerrar sesión" onClick={handleSignOut}>
              <LogOut size={18} />
            </IconButton>
          </div>
        </div>
      </aside>

      <div className="app-column">
        <header className="mobile-topbar">
          <div className="mobile-brand">
            <img src={logoSrc} alt="" className="brand-logo" />
            <strong>{brand.name || 'TRiDY'}</strong>
          </div>
          <div className="mobile-topbar-actions">
            <button type="button" className="btn btn-primary btn-sm mobile-new" onClick={onNewQuote}>
              <Plus size={17} aria-hidden="true" />
              <span>Cotizar</span>
            </button>
            <span className="avatar avatar-sm" title={displayName} aria-hidden="true">
              {initials(displayName)}
            </span>
          </div>
        </header>

        <main className="main-content">{children}</main>

        <nav className="mobile-nav" aria-label="Navegación principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`mobile-nav-item ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => onNavigate(item.path)}
              >
                <span className="mobile-nav-icon">
                  <Icon size={21} strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
                  {(item.id === 'pedidos' && activeOrders > 0) ||
                  (item.id === 'cotizaciones' && pendingQuotes > 0) ||
                  (item.id === 'solicitudes' && pendingRequests > 0) ? (
                    <span className="nav-dot" />
                  ) : null}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
