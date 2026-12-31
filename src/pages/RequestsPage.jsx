import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Inbox,
  Package,
  Phone,
  RefreshCw,
  Search,
  Timer,
  User,
  Weight,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppProvider.jsx';
import { Badge, Button, EmptyState, Modal } from '../components/ui.jsx';
import { formatDuration, formatMoney, formatVes } from '../js/calculator.js';
import { formatDateTime } from '../lib/format.js';
import { buildDraftFromPublicRequest, updatePublicQuoteRequest } from '../lib/services.js';
import { safeExternalUrl } from '../lib/browser.js';
import { formatOrderNumber } from '../js/quote.js';

const STATUS_META = {
  pendiente: { label: 'Pendiente', tone: 'amber', icon: Clock },
  aceptada: { label: 'Aceptada', tone: 'green', icon: CheckCircle2 },
  rechazada: { label: 'Rechazada', tone: 'red', icon: XCircle },
};

const FILTERS = [
  { id: 'todas', label: 'Todas' },
  { id: 'pendiente', label: 'Pendientes' },
  { id: 'aceptada', label: 'Aceptadas' },
  { id: 'rechazada', label: 'Rechazadas' },
];

export default function RequestsPage({ onNavigate }) {
  const {
    publicRequests,
    requestsLoading,
    requestsError,
    refreshRequests,
    quotes,
    brand,
    printers,
    filaments,
    createOrUpdateQuote,
    user,
    pushToast,
  } = useApp();
  const [status, setStatus] = useState('todas');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState('');
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectBusy, setRejectBusy] = useState(false);

  const counts = useMemo(() => {
    const base = { todas: publicRequests.length, pendiente: 0, aceptada: 0, rechazada: 0 };
    for (const request of publicRequests) {
      if (base[request.status] !== undefined) base[request.status] += 1;
    }
    return base;
  }, [publicRequests]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return publicRequests.filter((request) => {
      if (status !== 'todas' && request.status !== status) return false;
      if (!term) return true;
      return [request.reference, request.clientName, request.clientPhone, request.modelTitle]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [publicRequests, search, status]);

  const hasFilters = status !== 'todas' || Boolean(search.trim());

  function clearFilters() {
    setStatus('todas');
    setSearch('');
  }

  function linkedQuoteFor(request) {
    return (
      (request.convertedQuoteId && quotes.find((quote) => quote.id === request.convertedQuoteId)) ||
      quotes.find((quote) => quote.id === request.id) ||
      null
    );
  }

  async function handleAccept(request) {
    if (busyId) return;
    setBusyId(request.id);
    try {
      const existingQuote = linkedQuoteFor(request);
      let saved = existingQuote;
      if (!saved) {
        const item = buildDraftFromPublicRequest(request, { filaments, printers, brand });
        const noteLines = [`Solicitud ${request.reference} recibida desde el portal público.`];
        if (request.modelUrl) noteLines.push(`Modelo: ${request.modelUrl}`);
        if (request.profileName) noteLines.push(`Perfil: ${request.profileName}`);
        const payload = {
          id: request.id,
          clientName: request.clientName,
          clientPhone: request.clientPhone,
          title: request.modelTitle || `Solicitud ${request.reference}`,
          notes: noteLines.join('\n'),
          discountPct: 0,
          productionStatus: 'por_hacer',
          paymentStatus: 'por_cobrar',
          priority: 'normal',
          dueDate: '',
          quoteStatus: 'borrador',
          currency: request.currency,
          rateSource: request.rateSource,
          initialRate: request.exchangeRate,
          sentAt: null,
          approvedAt: null,
          rejectedAt: null,
        };
        saved = await createOrUpdateQuote(payload, [item], { isNew: true });
      }
      if (request.status !== 'aceptada' || request.convertedQuoteId !== saved.id) {
        await updatePublicQuoteRequest(request.id, {
          status: 'aceptada',
          convertedQuoteId: saved.id,
          reviewedBy: user?.id || null,
        });
      }
      await refreshRequests({ silent: true });
      pushToast(
        existingQuote
          ? 'Solicitud vinculada con su cotización'
          : 'Solicitud aceptada · cotización en borrador creada'
      );
      const target =
        saved.quoteStatus === 'aprobada' ? `/pedidos/${saved.id}` : `/cotizaciones/${saved.id}`;
      onNavigate(target);
    } catch (err) {
      pushToast(
        err?.message || 'No se pudo aceptar la solicitud. El borrador no se creó o no se pudo vincular.',
        'error'
      );
    } finally {
      setBusyId('');
    }
  }

  function openReject(request) {
    setRejectTarget(request);
    setRejectReason('');
  }

  async function confirmReject() {
    if (!rejectTarget || rejectBusy) return;
    setRejectBusy(true);
    try {
      await updatePublicQuoteRequest(rejectTarget.id, {
        status: 'rechazada',
        rejectionReason: rejectReason.trim(),
        reviewedBy: user?.id || null,
      });
      await refreshRequests({ silent: true });
      pushToast('Solicitud rechazada. El motivo ya está visible para el cliente.');
      setRejectTarget(null);
      setRejectReason('');
    } catch (err) {
      pushToast(err?.message || 'No se pudo rechazar la solicitud.', 'error');
    } finally {
      setRejectBusy(false);
    }
  }

  return (
    <div className="page page-requests">
      <header className="page-head">
        <div>
          <span className="eyebrow">Solicitudes del portal</span>
          <h1>Solicitudes</h1>
          <p>
            Cotizaciones base que llegan desde el portal público. Acéptalas para revisar el modelo con tus costos
            internos o recházalas indicando el motivo.
          </p>
        </div>
        <div className="page-head-actions">
          <a className="btn btn-secondary btn-sm" href="/cliente" target="_blank" rel="noopener noreferrer">
            <ExternalLink size={16} aria-hidden="true" /> Abrir portal
          </a>
          <Button
            variant="secondary"
            icon={RefreshCw}
            loading={requestsLoading}
            onClick={() => refreshRequests({ notify: true })}
          >
            Actualizar
          </Button>
        </div>
      </header>

      {requestsError ? (
        <div className="form-error requests-error" role="alert">
          <AlertTriangle size={17} aria-hidden="true" />
          <span>{requestsError}</span>
          <button type="button" className="mini-link-btn" onClick={() => refreshRequests({ notify: true })}>
            Reintentar
          </button>
        </div>
      ) : null}

      {publicRequests.length > 0 ? (
        <section className="card requests-filter-card" aria-label="Buscar y filtrar solicitudes">
          <label className="search-box" htmlFor="requests-search">
            <Search size={18} aria-hidden="true" />
            <input
              id="requests-search"
              type="search"
              placeholder="Buscar por referencia, cliente, producto o teléfono..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search ? (
              <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="Limpiar búsqueda">
                <X size={16} />
              </button>
            ) : null}
          </label>
          <div className="chip-row" role="group" aria-label="Filtrar solicitudes por estado">
            {FILTERS.map((filter) => (
              <button
                key={filter.id}
                type="button"
                className={`chip ${status === filter.id ? 'active' : ''}`}
                aria-pressed={status === filter.id}
                onClick={() => setStatus(filter.id)}
              >
                {filter.label}
                <span className="chip-count">{counts[filter.id] ?? 0}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {requestsLoading && publicRequests.length === 0 ? (
        <section className="card request-loading-card">
          <span className="client-state-icon is-loading">
            <RefreshCw size={21} className="spin" aria-hidden="true" />
          </span>
          <div>
            <strong>Cargando solicitudes…</strong>
            <p>Consultando las peticiones recibidas desde el portal.</p>
          </div>
        </section>
      ) : publicRequests.length === 0 ? (
        <section className="card">
          <EmptyState
            icon={Inbox}
            title="Todavía no hay solicitudes"
            text="Cuando un cliente calcule su estimado en el portal público, su solicitud aparecerá aquí con su referencia y seguimiento privado."
            action={
              <a className="btn btn-secondary" href="/cliente" target="_blank" rel="noopener noreferrer">
                <ExternalLink size={17} aria-hidden="true" /> Abrir portal de clientes
              </a>
            }
          />
        </section>
      ) : visible.length === 0 ? (
        <section className="card">
          <EmptyState
            icon={Search}
            title="Sin resultados"
            text="Ninguna solicitud coincide con la búsqueda o el estado seleccionado."
            action={
              <Button variant="secondary" onClick={clearFilters}>
                Limpiar filtros
              </Button>
            }
          />
        </section>
      ) : (
        <>
          {hasFilters ? (
            <button type="button" className="filter-clear request-clear-row" onClick={clearFilters}>
              <X size={14} aria-hidden="true" /> Limpiar filtros
            </button>
          ) : null}
          <div className="requests-grid">
            {visible.map((request) => {
              const meta = STATUS_META[request.status] || STATUS_META.pendiente;
              const StatusIcon = meta.icon;
              const quote = linkedQuoteFor(request);
              const modelUrl = safeExternalUrl(request.modelUrl);
              const vesTotal = request.estimatedTotalVes || request.estimatedTotal * request.exchangeRate;
              return (
                <article key={request.id} className={`request-card request-card-${request.status}`}>
                  <header className="request-card-head">
                    <div className="request-reference">
                      <span className="request-reference-label">Referencia</span>
                      <strong>{request.reference}</strong>
                      <small>{formatDateTime(request.createdAt)}</small>
                    </div>
                    <Badge tone={meta.tone} icon={StatusIcon}>
                      {meta.label}
                    </Badge>
                  </header>

                  <div className="request-main">
                    <div>
                      <h2>{request.modelTitle || 'Modelo sin título'}</h2>
                      <div className="request-client-line">
                        <span>
                          <User size={14} aria-hidden="true" /> {request.clientName}
                        </span>
                        <a href={`tel:${request.clientPhone}`}>
                          <Phone size={14} aria-hidden="true" /> {request.clientPhone}
                        </a>
                      </div>
                    </div>
                    <div className="request-price">
                      <small>Estimado público</small>
                      <strong>{formatMoney(request.estimatedTotal, request.currency)}</strong>
                      {Number(request.estimatedTotalVes) > 0 ? (
                        <span>{formatVes(vesTotal, brand.vesLabel || 'Bs.')}</span>
                      ) : null}
                    </div>
                  </div>

                  <div className="request-specs">
                    <span>
                      <span
                        className="client-color-dot"
                        style={{ background: request.materialColor || '#AAFF01' }}
                      />
                      {request.materialName || 'Material'} · {request.materialType || '—'}
                    </span>
                    <span>
                      <Package size={14} aria-hidden="true" /> {request.quantity} u.
                    </span>
                    <span>
                      <Weight size={14} aria-hidden="true" /> {Number(request.grams || 0).toFixed(1)} g
                    </span>
                    <span>
                      <Timer size={14} aria-hidden="true" /> {formatDuration(request.seconds)}
                    </span>
                  </div>

                  {request.profileName ? (
                    <p className="request-profile">Perfil: {request.profileName}</p>
                  ) : null}

                  {request.status === 'rechazada' && request.rejectionReason ? (
                    <p className="request-rejection-note">
                      <strong>Motivo visible al cliente:</strong> {request.rejectionReason}
                    </p>
                  ) : null}

                  <footer className="request-actions">
                    <div className="request-links">
                      {modelUrl ? (
                        <a href={modelUrl} target="_blank" rel="noopener noreferrer">
                          Ver modelo <ExternalLink size={14} aria-hidden="true" />
                        </a>
                      ) : null}
                      {quote ? (
                        <span>
                          {quote.quoteStatus === 'aprobada'
                            ? `Pedido ${formatOrderNumber(quote.quoteNumber)}`
                            : `Borrador ${formatOrderNumber(quote.quoteNumber)}`}
                        </span>
                      ) : null}
                    </div>

                    <div className="request-buttons">
                      {request.status === 'pendiente' || (request.status === 'aceptada' && !quote) ? (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={XCircle}
                            onClick={() => openReject(request)}
                            disabled={busyId === request.id}
                          >
                            Rechazar
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            icon={FileText}
                            loading={busyId === request.id}
                            onClick={() => handleAccept(request)}
                          >
                            Aceptar y crear borrador
                          </Button>
                        </>
                      ) : quote ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={quote.quoteStatus === 'aprobada' ? CheckCircle2 : FileText}
                          onClick={() =>
                            onNavigate(
                              quote.quoteStatus === 'aprobada'
                                ? `/pedidos/${quote.id}`
                                : `/cotizaciones/${quote.id}`
                            )
                          }
                        >
                          {quote.quoteStatus === 'aprobada' ? 'Abrir pedido' : 'Abrir borrador'}
                        </Button>
                      ) : (
                        <span className="request-terminal-note">Sin acciones pendientes</span>
                      )}
                    </div>
                  </footer>
                </article>
              );
            })}
          </div>
        </>
      )}

      <Modal
        open={Boolean(rejectTarget)}
        onClose={rejectBusy ? undefined : () => setRejectTarget(null)}
        title={`Rechazar ${rejectTarget?.reference || 'solicitud'}`}
        subtitle="El equipo no continuará con esta solicitud."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRejectTarget(null)} disabled={rejectBusy}>
              Cancelar
            </Button>
            <Button variant="danger" icon={XCircle} loading={rejectBusy} onClick={confirmReject}>
              Rechazar solicitud
            </Button>
          </>
        }
      >
        <div className="form-grid">
          <p className="form-hint request-reject-help">
            Escribe un motivo si quieres que el cliente sepa por qué no pudimos aceptarla. Es opcional y el cliente verá
            este texto en su enlace privado de seguimiento.
          </p>
          <label className="field" htmlFor="request-reject-reason">
            <span className="field-label">Motivo para el cliente (opcional)</span>
            <textarea
              id="request-reject-reason"
              className="textarea"
              maxLength={300}
              placeholder="Ej. El material elegido no está disponible para este modelo o el archivo necesita revisión."
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
            />
            <span className="field-hint">{rejectReason.length}/300</span>
          </label>
        </div>
      </Modal>
    </div>
  );
}
