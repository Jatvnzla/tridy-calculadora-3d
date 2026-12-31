import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageCircle,
  Package,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import ClientShell from '../components/ClientShell.jsx';
import { Button } from '../components/ui.jsx';
import { formatDateTime } from '../lib/format.js';
import { formatMoney, formatVes } from '../js/calculator.js';
import { useApp } from '../context/AppProvider.jsx';
import { fetchPortalConfig, fetchPublicRequest } from '../lib/publicPortal.js';
import { copyToClipboard, whatsappPhone } from '../lib/browser.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS_META = {
  pendiente: {
    label: 'Pendiente de revisión',
    tone: 'amber',
    icon: Clock,
    heading: 'Recibimos tu solicitud',
    text: 'El equipo está revisando el modelo y los detalles de impresión. Te contactaremos por WhatsApp con el precio final.',
  },
  aceptada: {
    label: 'Aceptada',
    tone: 'green',
    icon: CheckCircle2,
    heading: '¡Tu solicitud fue aceptada!',
    text: 'El equipo te contactará por WhatsApp para coordinar el precio final y los siguientes pasos.',
  },
  rechazada: {
    label: 'Rechazada',
    tone: 'red',
    icon: XCircle,
    heading: 'No pudimos aceptar esta solicitud',
    text: 'Escríbenos por WhatsApp si quieres revisar el motivo o cotizar otro modelo.',
  },
};

function materialLabel(name = '', type = '') {
  const cleanName = String(name || '').trim();
  const cleanType = String(type || '').trim();
  if (!cleanName) return cleanType || 'Material';
  if (!cleanType || cleanName.toUpperCase() === cleanType.toUpperCase()) return cleanName;
  return `${cleanName} · ${cleanType}`;
}

function buildTrackingMessage(request) {
  const statusLine =
    request.status === 'aceptada'
      ? 'Vi que fue aceptada y quiero coordinar los siguientes pasos.'
      : request.status === 'rechazada'
        ? 'Vi que fue rechazada y quiero consultar el motivo.'
        : 'Quiero consultar el avance de mi solicitud.';
  return [
    `Hola, soy ${request.client_name || 'un cliente'}.`,
    `Te escribo por mi solicitud *${request.reference}*.`,
    request.model_title ? `Modelo: ${request.model_title}` : '',
    statusLine,
  ]
    .filter(Boolean)
    .join('\n');
}

export default function ClientTrackingPage({ token = '' }) {
  const { pushToast } = useApp();
  const [request, setRequest] = useState(null);
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      if (!UUID_RE.test(String(token || '').trim())) {
        if (!cancelled) {
          setRequest(null);
          setError('No encontramos esta solicitud. Revisa que el enlace de seguimiento esté completo.');
          setLoading(false);
        }
        return;
      }
      const [requestResult, configResult] = await Promise.allSettled([
        fetchPublicRequest(String(token).trim()),
        fetchPortalConfig(),
      ]);
      if (cancelled) return;
      if (configResult.status === 'fulfilled') setConfig(configResult.value);
      if (requestResult.status === 'rejected') {
        setRequest(null);
        setError(requestResult.reason?.message || 'No encontramos esta solicitud.');
      } else {
        setRequest(requestResult.value);
      }
      setLoading(false);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [token, reloadKey]);

  useEffect(() => {
    if (request?.reference) {
      document.title = `Solicitud ${request.reference} · ${request.business_name || 'TRiDY'}`;
    } else {
      document.title = 'Seguimiento de solicitud · TRiDY';
    }
  }, [request]);

  if (loading) {
    return (
      <ClientShell config={config}>
        <section className="client-state-card">
          <span className="client-state-icon is-loading">
            <RefreshCw size={22} className="spin" aria-hidden="true" />
          </span>
          <h1>Buscando tu solicitud…</h1>
          <p>Estamos consultando el estado más reciente.</p>
        </section>
      </ClientShell>
    );
  }

  if (error || !request) {
    return (
      <ClientShell config={config}>
        <section className="client-state-card">
          <span className="client-state-icon is-error">
            <AlertTriangle size={23} aria-hidden="true" />
          </span>
          <h1>No encontramos tu solicitud</h1>
          <p>{error || 'Revisa que el enlace de seguimiento esté completo.'}</p>
          <div className="client-state-actions">
            <Button variant="secondary" icon={RefreshCw} onClick={() => setReloadKey((key) => key + 1)}>
              Intentar de nuevo
            </Button>
            <a className="btn btn-ghost" href="/cliente">
              <ArrowLeft size={17} aria-hidden="true" /> Ir al portal
            </a>
          </div>
        </section>
      </ClientShell>
    );
  }

  const meta = STATUS_META[request.status] || STATUS_META.pendiente;
  const StatusIcon = meta.icon;
  const shellConfig = config || { business: { name: request.business_name || 'TRiDY' } };
  const waNumber = whatsappPhone(request.whatsapp || config?.business?.whatsapp || '');
  const waHref = `https://wa.me/${waNumber}?text=${encodeURIComponent(buildTrackingMessage(request))}`;
  const showVes = (config ? config.showVes !== false : true) && Number(request.estimated_total_ves) > 0;
  const vesLabel = request.ves_label || config?.vesLabel || 'Bs.';

  return (
    <ClientShell config={shellConfig} compact>
      <div className="client-tracking-wrap">
        <a className="client-back-link" href="/cliente">
          <ArrowLeft size={16} aria-hidden="true" /> Volver al portal
        </a>

        <section className={`client-tracking-card status-${request.status}`}>
          <header className="client-tracking-head">
            <div>
              <span className="client-eyebrow">Seguimiento de solicitud</span>
              <h1>{request.reference}</h1>
              <p>Creada el {formatDateTime(request.created_at)}</p>
            </div>
            <span className={`client-status-pill status-${request.status}`}>
              <StatusIcon size={16} aria-hidden="true" /> {meta.label}
            </span>
          </header>

          <div className={`client-status-banner status-${request.status}`}>
            <span className="client-status-banner-icon">
              <StatusIcon size={23} aria-hidden="true" />
            </span>
            <div>
              <h2>{meta.heading}</h2>
              <p>{meta.text}</p>
            </div>
          </div>

          {request.status === 'rechazada' && request.rejection_reason ? (
            <div className="client-rejection-reason" role="note">
              <span>Motivo indicado por el equipo</span>
              <p>{request.rejection_reason}</p>
            </div>
          ) : null}

          <div className="client-tracking-grid">
            <div className="client-tracking-summary">
              <span className="client-eyebrow">Tu solicitud</span>
              <h2>{request.model_title || 'Modelo sin título'}</h2>
              <dl className="client-summary-list">
                <div>
                  <dt>Material</dt>
                  <dd>
                    <span className="client-color-dot" style={{ background: request.material_color || '#AAFF01' }} />
                    {materialLabel(request.material_name, request.material_type)}
                  </dd>
                </div>
                <div>
                  <dt>Cantidad</dt>
                  <dd>{request.quantity}</dd>
                </div>
                <div>
                  <dt>Cliente</dt>
                  <dd>{request.client_name}</dd>
                </div>
                <div>
                  <dt>Enlace del modelo</dt>
                  <dd>
                    {request.model_url ? (
                      <a href={request.model_url} target="_blank" rel="noopener noreferrer" className="client-inline-link">
                        Ver modelo <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    ) : (
                      'No indicado'
                    )}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="client-tracking-price">
              <span className="client-estimate-label">Precio base estimado</span>
              <strong>{formatMoney(request.estimated_total, request.currency)}</strong>
              {Number(request.quantity) > 1 ? (
                <small>
                  {formatMoney(request.estimated_unit_price, request.currency)} por unidad · {request.quantity} unidades
                </small>
              ) : null}
              {showVes ? (
                <span className="client-estimate-ves">
                  Aprox. {formatVes(request.estimated_total_ves, vesLabel)} a tasa {Number(request.exchange_rate).toFixed(2)}
                </span>
              ) : null}
              {request.status === 'aceptada' ? (
                <span className="client-price-note">
                  <Package size={14} aria-hidden="true" /> El precio final se coordina por WhatsApp.
                </span>
              ) : null}
            </div>
          </div>

          <div className="client-disclaimer" role="note">
            <ShieldCheck size={18} aria-hidden="true" />
            <p>{request.disclaimer || 'Precio base estimado. Puede subir o bajar según la revisión del modelo y el acuerdo con el responsable de ventas.'}</p>
          </div>

          <div className="client-tracking-actions">
            <a className="btn btn-primary btn-lg" href={waHref} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={19} aria-hidden="true" /> Escribir por WhatsApp
            </a>
            <Button variant="secondary" icon={RefreshCw} onClick={() => setReloadKey((key) => key + 1)}>
              Actualizar estado
            </Button>
          </div>
        </section>

        <div className="client-tracking-foot">
          <p>
            <ShieldCheck size={15} aria-hidden="true" /> Sin pagos en línea. Cualquier cambio de precio se acuerda
            contigo antes de producir.
          </p>
          <button
            type="button"
            className="client-text-button"
            onClick={async () => {
              const ok = await copyToClipboard(window.location.href);
              pushToast(ok ? 'Enlace de seguimiento copiado' : 'No se pudo copiar el enlace', ok ? 'success' : 'error');
            }}
          >
            Copiar este enlace de seguimiento
          </button>
        </div>
      </div>
    </ClientShell>
  );
}
