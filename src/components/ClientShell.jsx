import { ShieldCheck } from 'lucide-react';
import defaultLogoUrl from '../assets/logo.webp';
import { accentCssVars } from '../lib/theme.js';

export default function ClientShell({ config, children, compact = false }) {
  const business = config?.business || {};
  const businessName = business.name || 'TRiDY';
  const logoSrc = business.logoDataUrl || defaultLogoUrl;
  const year = new Date().getFullYear();
  const accentStyle = accentCssVars(config?.accentId);

  return (
    <div className="client-shell" style={accentStyle}>
      <header className="client-header">
        <a className="client-brand" href="#/cliente" aria-label={`${businessName} · Portal de clientes`}>
          <img src={logoSrc} alt="" className="client-logo" />
          <span className="client-brand-copy">
            <strong>{businessName}</strong>
            <small>{business.tagline || 'Impresión 3D a medida'}</small>
          </span>
        </a>
        <span className="client-label">
          <ShieldCheck size={15} aria-hidden="true" />
          Portal de clientes
        </span>
      </header>

      <main className={`client-main ${compact ? 'client-main-compact' : ''}`}>{children}</main>

      <footer className="client-footer">
        <span>
          © {year} {businessName}
        </span>
        <span>Cotización y seguimiento en línea</span>
      </footer>
    </div>
  );
}
