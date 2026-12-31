import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  MessageCircle,
  Pencil,
  RefreshCw,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppProvider.jsx';
import { Badge, Button, ConfirmDialog, EmptyState, IconButton } from '../components/ui.jsx';
import { ItemCard } from './OrderDetailPage.jsx';
import { formatDuration, formatMoney, formatVes } from '../js/calculator.js';
import { getQuoteStatus } from '../js/constants.js';
import { computeOrderTotals } from '../js/orderMath.js';
import { buildQuoteMessage, formatOrderNumber } from '../js/quote.js';
import { getQuoteRate } from '../js/currency.js';
import { formatDateTime } from '../lib/format.js';
import { copyToClipboard, openWhatsapp, whatsappPhone } from '../lib/browser.js';

const BANNER_ICONS = {
  borrador: FileText,
  enviada: Send,
  aprobada: CheckCircle2,
  rechazada: XCircle,
};

export default function QuoteDetailPage({ quoteId, onNavigate }) {
  const { quotes, brand, liveRates, quickUpdateQuote, removeQuote, pushToast } = useApp();
  const quote = quotes.find((q) => q.id === quoteId) || null;
  const [busy, setBusy] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const totals = useMemo(
    () => computeOrderTotals(quote?.items || [], quote?.discountPct || 0),
    [quote?.items, quote?.discountPct]
  );
  const rateInfo = useMemo(() => getQuoteRate(quote, brand, liveRates), [quote, brand, liveRates]);
  const currency = quote?.currency || brand?.workingCurrency || 'EUR';
  const money = (value) => formatMoney(value, currency);
  const quoteText = useMemo(
    () => (quote ? buildQuoteMessage(quote, quote.items, brand, rateInfo) : ''),
    [quote, brand, rateInfo]
  );

  if (!quote) {
    return (
      <div className="page">
        <button type="button" className="back-link" onClick={() => onNavigate('/')}>
          <ArrowLeft size={17} aria-hidden="true" /> Volver a cotizaciones
        </button>
        <section className="card">
          <EmptyState
            icon={XCircle}
            title="Cotización no encontrada"
            text="Puede que se haya eliminado o que el enlace ya no sea válido."
            action={
              <Button variant="primary" onClick={() => onNavigate('/')}>
                Ir a cotizaciones
              </Button>
            }
          />
        </section>
      </div>
    );
  }

  const status = getQuoteStatus(quote.quoteStatus);
  const BannerIcon = BANNER_ICONS[status.id] || FileText;
  const isApproved = status.id === 'aprobada';
  const phoneDigits = whatsappPhone(quote.clientPhone);
  const targetPhone = phoneDigits || whatsappPhone(brand.whatsapp);
  const hasItems = quote.items.length > 0;

  async function patch(patchData, label, nextBusy = 'status') {
    if (busy) return false;
    setBusy(nextBusy);
    try {
      await quickUpdateQuote(quote.id, patchData);
      if (label) pushToast(label);
      return true;
    } catch (err) {
      pushToast(err?.message || 'No se pudo actualizar la cotización', 'error');
      return false;
    } finally {
      setBusy('');
    }
  }

  async function handleSend() {
    if (!hasItems) {
      pushToast('Agrega productos antes de enviar la cotización', 'error');
      return;
    }
    openWhatsapp(quoteText, targetPhone);
    if (!phoneDigits && brand.whatsapp) {
      pushToast('El cliente no tiene WhatsApp; se abrió el del negocio para reenviar.', 'info');
    }
    if (status.id === 'borrador' || status.id === 'rechazada') {
      await patch({ quoteStatus: 'enviada' }, 'Cotización marcada como enviada');
    }
  }

  async function handleCopy() {
    if (!hasItems) {
      pushToast('Agrega productos antes de copiar la cotización', 'error');
      return;
    }
    const ok = await copyToClipboard(quoteText);
    pushToast(ok ? 'Cotización copiada al portapapeles' : 'No se pudo copiar el texto', ok ? 'success' : 'error');
  }

  async function handleApprove() {
    const ok = await patch({ quoteStatus: 'aprobada' }, '¡Cliente aprobó! Pedido creado', 'approve');
    if (ok) onNavigate(`/pedidos/${quote.id}`);
  }

  async function handleReject() {
    await patch({ quoteStatus: 'rechazada' }, 'Cotización marcada como rechazada');
  }

  async function handleReopen() {
    await patch({ quoteStatus: 'borrador' }, 'Cotización reabierta como borrador');
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await removeQuote(quote.id);
      pushToast('Cotización eliminada');
      onNavigate('/', { replace: true });
    } catch (err) {
      pushToast(err?.message || 'No se pudo eliminar la cotización', 'error');
      setDeleting(false);
    }
  }

  return (
    <div className="page page-quote-detail">
      <button type="button" className="back-link" onClick={() => onNavigate('/')}>
        <ArrowLeft size={17} aria-hidden="true" /> Todas las cotizaciones
      </button>

      <header className="order-detail-head">
        <div className="order-detail-title">
          <div className="order-detail-kicker">
            <span className="eyebrow">Cotización {formatOrderNumber(quote.quoteNumber)}</span>
            <Badge tone={status.tone}>{status.label}</Badge>
            {quote.createdAt ? <span className="muted-dot">Creada {formatDateTime(quote.createdAt)}</span> : null}
          </div>
          <h1>{quote.clientName || 'Cliente sin nombre'}</h1>
          <p>{status.hint}</p>
        </div>
        <div className="order-detail-actions">
          {!isApproved ? (
            <Button variant="secondary" icon={Pencil} onClick={() => onNavigate(`/cotizaciones/${quote.id}/editar`)}>
              Editar cotización
            </Button>
          ) : (
            <Button variant="primary" icon={ArrowUpRight} onClick={() => onNavigate(`/pedidos/${quote.id}`)}>
              Abrir pedido
            </Button>
          )}
          <IconButton label="Eliminar cotización" variant="danger" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={18} />
          </IconButton>
        </div>
      </header>

      <div className="order-detail-grid">
        <div className="order-detail-main">
          <section className={`card quote-banner quote-banner-${status.id}`}>
            <span className="quote-banner-icon" aria-hidden="true">
              <BannerIcon size={22} />
            </span>
            <div>
              {status.id === 'borrador' ? (
                <>
                  <h2>Lista para enviar al cliente</h2>
                  <p>Envíala por WhatsApp. Cuando el cliente apruebe, pulsa “Cliente aprobó” y se creará el pedido para producción.</p>
                </>
              ) : null}
              {status.id === 'enviada' ? (
                <>
                  <h2>Esperando respuesta del cliente</h2>
                  <p>Cuando confirme, pulsa “Cliente aprobó” para crear el pedido y empezar su seguimiento.</p>
                </>
              ) : null}
              {status.id === 'aprobada' ? (
                <>
                  <h2>Cliente aprobó · Pedido creado</h2>
                  <p>La producción, el cobro y la prioridad ya se gestionan desde Pedidos.</p>
                </>
              ) : null}
              {status.id === 'rechazada' ? (
                <>
                  <h2>El cliente no aprobó esta cotización</h2>
                  <p>Puedes editarla y reenviarla, reabrirla como borrador o eliminarla.</p>
                </>
              ) : null}
            </div>
          </section>

          <section className="card order-items-card">
            <header className="card-head">
              <div>
                <span className="eyebrow">Contenido</span>
                <h2>Productos de la cotización</h2>
                <p>
                  {quote.items.length
                    ? `${quote.items.length} ${quote.items.length === 1 ? 'producto' : 'productos'} · ${totals.units} ${totals.units === 1 ? 'unidad' : 'unidades'}`
                    : 'Esta cotización todavía no tiene productos.'}
                </p>
              </div>
            </header>
            {!hasItems ? (
              <EmptyState compact icon={FileText} title="Sin productos" text="Edita la cotización para agregar al menos un producto." />
            ) : (
              <div className="order-items-list">
                {quote.items.map((item, index) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    index={index}
                    editing={false}
                    expanded={expandedId === item.id}
                    onToggleExpand={() => setExpandedId((prev) => (prev === item.id ? null : item.id))}
                    currency={currency}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="order-detail-side">
          <section className="card summary-card">
            <header className="card-head card-head-compact">
              <div>
                <h2>Resumen</h2>
                <p>{totals.itemCount} {totals.itemCount === 1 ? 'producto' : 'productos'} · {totals.units} u.</p>
              </div>
            </header>
            <div className="summary-lines">
              <div>
                <span>Subtotal</span>
                <strong>{money(totals.subtotal)}</strong>
              </div>
              {totals.discountAmount > 0 ? (
                <div className="discount-line">
                  <span>Descuento ({totals.discountPct}%)</span>
                  <strong>-{money(totals.discountAmount)}</strong>
                </div>
              ) : null}
              <div className="summary-total-line">
                <span>Total cotizado</span>
                <strong>{money(totals.total)}</strong>
              </div>
              {brand.showVes && rateInfo.rate > 0 ? (
                <div className="summary-ves-line">
                  <span>En {brand.vesLabel || 'Bs.'}</span>
                  <strong>{formatVes(totals.total * rateInfo.rate, brand.vesLabel)}</strong>
                </div>
              ) : null}
            </div>
            <div className="internal-box">
              <div className="internal-box-head">
                <span>Resumen interno</span>
                <small>Solo equipo</small>
              </div>
              <div className="internal-grid">
                <div>
                  <small>Costo estimado</small>
                  <strong>{money(totals.totalCost)}</strong>
                </div>
                <div>
                  <small>Ganancia estimada</small>
                  <strong className={totals.profit >= 0 ? 'green-text' : 'red-text'}>{money(totals.profit)}</strong>
                </div>
                <div>
                  <small>Margen</small>
                  <strong>{totals.marginPct.toFixed(1)}%</strong>
                </div>
                <div>
                  <small>Tiempo de máquina</small>
                  <strong>{formatDuration(totals.totalHours * 3600)}</strong>
                </div>
              </div>
            </div>
            {quote.sentAt ? (
              <div className="summary-due">
                <Send size={16} aria-hidden="true" />
                <span>Enviada: <strong>{formatDateTime(quote.sentAt)}</strong></span>
              </div>
            ) : null}
            {quote.approvedAt ? (
              <div className="summary-due">
                <Check size={16} aria-hidden="true" />
                <span>Aprobada: <strong>{formatDateTime(quote.approvedAt)}</strong></span>
              </div>
            ) : null}
          </section>

          <section className="card quote-card">
            <header className="card-head card-head-compact">
              <div>
                <h2>Cotización para el cliente</h2>
                <p>Todos los productos en un solo mensaje.</p>
              </div>
            </header>
            <pre className="quote-preview">{quoteText}</pre>
            <div className="quote-actions">
              {!isApproved ? (
                <>
                  <Button
                    variant={status.id === 'borrador' ? 'secondary' : 'primary'}
                    icon={CheckCircle2}
                    onClick={handleApprove}
                    loading={busy === 'approve'}
                    disabled={Boolean(busy)}
                    className="btn-full"
                  >
                    Cliente aprobó · Crear pedido
                  </Button>
                  <Button
                    variant={status.id === 'borrador' ? 'primary' : 'secondary'}
                    icon={MessageCircle}
                    onClick={handleSend}
                    loading={busy === 'status'}
                    disabled={Boolean(busy) || !hasItems}
                    className="btn-full"
                  >
                    {status.id === 'enviada' ? 'Reenviar por WhatsApp' : 'Enviar por WhatsApp'}
                  </Button>
                  <Button variant="secondary" icon={Copy} onClick={handleCopy} disabled={!hasItems} className="btn-full">
                    Copiar texto
                  </Button>
                  {status.id === 'enviada' ? (
                    <Button variant="ghost" icon={XCircle} onClick={handleReject} disabled={Boolean(busy)} className="btn-full">
                      Marcar como rechazada
                    </Button>
                  ) : null}
                  {status.id === 'rechazada' ? (
                    <Button variant="ghost" icon={RefreshCw} onClick={handleReopen} disabled={Boolean(busy)} className="btn-full">
                      Reabrir como borrador
                    </Button>
                  ) : null}
                </>
              ) : (
                <Button variant="primary" icon={ArrowUpRight} onClick={() => onNavigate(`/pedidos/${quote.id}`)} className="btn-full">
                  Abrir pedido
                </Button>
              )}
            </div>
            {!phoneDigits && !isApproved ? (
              <p className="form-hint">
                Esta cotización no tiene WhatsApp de cliente; se usará el número del negocio para reenviar. Puedes agregarlo editando la cotización.
              </p>
            ) : null}
          </section>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="¿Eliminar esta cotización?"
        message={`Se eliminará la cotización ${formatOrderNumber(quote.quoteNumber)} de ${quote.clientName || 'cliente sin nombre'} junto con sus productos.`}
        confirmLabel="Eliminar cotización"
        tone="danger"
        loading={deleting}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
