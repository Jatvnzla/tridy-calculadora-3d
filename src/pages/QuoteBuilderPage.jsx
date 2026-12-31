import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ExternalLink,
  FileText,
  Minus,
  Pencil,
  Phone,
  Plus,
  Save,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppProvider.jsx';
import { Button, ConfirmDialog, EmptyState, IconButton } from '../components/ui.jsx';
import ItemEditor from './ItemEditor.jsx';
import { formatDuration, formatMoney, formatVes } from '../js/calculator.js';
import { computeOrderTotals, getItemUnitPrice } from '../js/orderMath.js';
import { formatOrderNumber } from '../js/quote.js';
import { getQuoteRate } from '../js/currency.js';
import { safeExternalUrl } from '../lib/browser.js';

function draftFromQuote(quote) {
  return {
    id: quote?.id || crypto.randomUUID(),
    clientName: quote?.clientName || '',
    clientPhone: quote?.clientPhone || '',
    discountPct: Number(quote?.discountPct) || 0,
  };
}

export default function QuoteBuilderPage({ quoteId = null, onNavigate, registerNavGuard }) {
  const { quotes, brand, liveRates, createOrUpdateQuote, pushToast } = useApp();
  const isEdit = Boolean(quoteId);
  const existing = isEdit ? quotes.find((q) => q.id === quoteId) || null : null;
  const [draft, setDraft] = useState(() => draftFromQuote(existing));
  const [items, setItems] = useState(() => (existing?.items || []).map((item) => ({ ...item })));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [itemEditor, setItemEditor] = useState({ open: false, item: null });
  const [pendingNav, setPendingNav] = useState(null);
  const bypassGuardRef = useRef(false);

  useEffect(() => {
    const current = isEdit ? quotes.find((q) => q.id === quoteId) || null : null;
    setDraft(draftFromQuote(current));
    setItems((current?.items || []).map((item) => ({ ...item })));
    setDirty(false);
    setError('');
    setItemEditor({ open: false, item: null });
    setPendingNav(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteId]);

  useEffect(() => {
    if (!dirty) {
      registerNavGuard?.(null);
      return undefined;
    }
    registerNavGuard?.((target) => {
      if (bypassGuardRef.current) return true;
      setPendingNav(target);
      return false;
    });
    return () => registerNavGuard?.(null);
  }, [dirty, registerNavGuard]);

  useEffect(() => {
    if (!dirty) return undefined;
    function onBeforeUnload(event) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const totals = useMemo(() => computeOrderTotals(items, draft.discountPct), [items, draft.discountPct]);
  const draftCurrency = existing?.currency || brand.workingCurrency || 'EUR';
  const draftRate = existing ? getQuoteRate(existing, brand, liveRates).rate : Number(brand?.vesRate) || 0;
  const money = (value) => formatMoney(value, draftCurrency);
  const isApproved = existing?.quoteStatus === 'aprobada';

  function setField(field, value) {
    setDraft((prev) => ({ ...prev, [field]: value }));
    setDirty(true);
    setError('');
  }

  function handleItemSave(record) {
    setItems((prev) => {
      const idx = prev.findIndex((it) => it.id === record.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], ...record };
        return next;
      }
      return [...prev, record];
    });
    setDirty(true);
    setError('');
  }

  function changeQuantity(id, nextQty) {
    const qty = Math.max(1, Math.round(Number(nextQty) || 1));
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, quantity: qty, summary: { ...item.summary, quantity: qty } } : item
      )
    );
    setDirty(true);
  }

  function removeItem(id) {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setDirty(true);
  }

  function navigateAllowing(path, options) {
    bypassGuardRef.current = true;
    onNavigate(path, options);
    setTimeout(() => {
      bypassGuardRef.current = false;
    }, 300);
  }

  function requestLeave() {
    if (dirty) setPendingNav('/');
    else onNavigate('/');
  }

  async function handleSave() {
    if (items.length === 0) {
      setError('Agrega al menos un producto para guardar la cotización.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        ...(existing || {}),
        id: draft.id,
        clientName: draft.clientName.trim(),
        clientPhone: draft.clientPhone.trim(),
        discountPct: Math.min(90, Math.max(0, Number(draft.discountPct) || 0)),
        quoteStatus: 'borrador',
        currency: existing?.currency || brand.workingCurrency || 'EUR',
        rateSource: existing?.rateSource || brand.vesSource || 'eur_bcv',
        initialRate: existing?.initialRate || Number(brand.vesRate) || 0,
        sentAt: null,
        approvedAt: null,
        rejectedAt: null,
      };
      const saved = await createOrUpdateQuote(payload, items, { isNew: !isEdit });
      setDirty(false);
      pushToast(isEdit ? 'Cotización actualizada' : `Cotización ${formatOrderNumber(saved.quoteNumber)} creada`);
      navigateAllowing(`/cotizaciones/${saved.id}`, { replace: true });
    } catch (err) {
      setError(err?.message || 'No se pudo guardar la cotización. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  if (isEdit && !existing) {
    return (
      <div className="page">
        <button type="button" className="back-link" onClick={() => onNavigate('/')}>
          <ArrowLeft size={17} aria-hidden="true" /> Volver a cotizaciones
        </button>
        <section className="card">
          <EmptyState
            icon={AlertTriangle}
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

  if (isApproved) {
    return (
      <div className="page">
        <button type="button" className="back-link" onClick={() => onNavigate(`/pedidos/${existing.id}`)}>
          <ArrowLeft size={17} aria-hidden="true" /> Volver al pedido
        </button>
        <section className="card">
          <EmptyState
            icon={AlertTriangle}
            title="Este pedido ya fue aprobado"
            text="La cotización aprobada ya se convirtió en pedido. Puedes ajustar sus productos desde el detalle del pedido."
            action={
              <Button variant="primary" onClick={() => onNavigate(`/pedidos/${existing.id}`)}>
                Abrir pedido
              </Button>
            }
          />
        </section>
      </div>
    );
  }

  return (
    <div className="page page-quote-builder has-save-bar">
      <button type="button" className="back-link" onClick={requestLeave}>
        <ArrowLeft size={17} aria-hidden="true" /> Volver a cotizaciones
      </button>

      <header className="page-head quote-builder-head">
        <div>
          <span className="eyebrow">{isEdit ? `Editando ${formatOrderNumber(existing.quoteNumber)}` : 'Nueva cotización'}</span>
          <h1>{draft.clientName.trim() || (isEdit ? 'Editar cotización' : 'Nueva cotización')}</h1>
          <p>Solo necesitas los productos. El resto ya viene configurado para que cotices rápido.</p>
        </div>
      </header>

      {error ? (
        <div className="form-error page-alert" role="alert">
          <AlertTriangle size={17} aria-hidden="true" /> {error}
        </div>
      ) : null}

      <div className="quote-builder-grid">
        <div className="quote-builder-main">
          <section className="card client-card">
            <header className="card-head card-head-compact">
              <div>
                <h2>Cliente</h2>
                <p>Opcional. Si lo dejas vacío, la cotización sale con saludo genérico.</p>
              </div>
            </header>
            <div className="form-grid form-grid-2">
              <label className="field" htmlFor="quote-client">
                <span className="field-label">Nombre del cliente</span>
                <span className="input-icon-wrap">
                  <User size={16} aria-hidden="true" />
                  <input
                    id="quote-client"
                    className="input has-icon"
                    type="text"
                    placeholder="Ej. María González"
                    value={draft.clientName}
                    onChange={(e) => setField('clientName', e.target.value)}
                    data-autofocus
                  />
                </span>
              </label>
              <label className="field" htmlFor="quote-phone">
                <span className="field-label">WhatsApp <span className="optional-tag">opcional</span></span>
                <span className="input-icon-wrap">
                  <Phone size={16} aria-hidden="true" />
                  <input
                    id="quote-phone"
                    className="input has-icon"
                    type="tel"
                    inputMode="tel"
                    placeholder="584121234567"
                    value={draft.clientPhone}
                    onChange={(e) => setField('clientPhone', e.target.value)}
                  />
                </span>
              </label>
            </div>
          </section>

          <section className="card quote-products-card">
            <header className="card-head">
              <div>
                <h2>Productos</h2>
                <p>
                  {items.length
                    ? `${items.length} ${items.length === 1 ? 'producto' : 'productos'} · ${totals.units} ${totals.units === 1 ? 'unidad' : 'unidades'}`
                    : 'Pega el enlace, sube tu .3mf o agrégalo manualmente.'}
                </p>
              </div>
              {items.length > 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={Plus}
                  onClick={() => setItemEditor({ open: true, item: null })}
                >
                  Agregar producto
                </Button>
              ) : null}
            </header>

            {items.length === 0 ? (
              <EmptyState
                compact
                icon={Sparkles}
                title="Agrega el primer producto"
                text="Lo más rápido: pega el enlace de MakerWorld o Printables, o sube el archivo .3mf. El nombre, gramos, tiempo y precio se completan solos."
                action={
                  <Button variant="primary" icon={Plus} onClick={() => setItemEditor({ open: true, item: null })}>
                    Agregar producto
                  </Button>
                }
              />
            ) : (
              <div className="quote-draft-list">
                {items.map((item) => {
                  const qty = Math.max(1, Number(item.quantity) || 1);
                  const unit = getItemUnitPrice(item);
                  const summary = item.summary || {};
                  const designUrl = safeExternalUrl(item.config?.sourceUrl);
                  return (
                    <article key={item.id} className="quote-draft-item">
                      <div className="quote-draft-main">
                        <span className="quote-draft-icon" aria-hidden="true">
                          <FileText size={18} />
                        </span>
                        <div className="quote-draft-copy">
                          <h3>{item.name}</h3>
                          <p>
                            {formatDuration(Number(summary.totalHours || 0) * 3600)} /u ·{' '}
                            {Number(summary.totalGrams || 0).toFixed(1)} g /u
                            {summary.printerName ? ` · ${summary.printerName}` : ''}
                          </p>
                          {item.config?.extrasNote ? <small>Incluye: {item.config.extrasNote}</small> : null}
                          {designUrl ? (
                            <a
                              className="design-link quote-design-link"
                              href={designUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Abrir diseño original: ${designUrl}`}
                            >
                              <ExternalLink size={13} aria-hidden="true" />
                              Ver diseño original
                            </a>
                          ) : null}
                        </div>
                        <div className="qty-stepper" role="group" aria-label={`Cantidad de ${item.name}`}>
                          <button
                            type="button"
                            onClick={() => changeQuantity(item.id, qty - 1)}
                            disabled={qty <= 1}
                            aria-label={`Disminuir cantidad de ${item.name}`}
                          >
                            <Minus size={15} />
                          </button>
                          <span aria-live="polite">{qty}</span>
                          <button
                            type="button"
                            onClick={() => changeQuantity(item.id, qty + 1)}
                            aria-label={`Aumentar cantidad de ${item.name}`}
                          >
                            <Plus size={15} />
                          </button>
                        </div>
                        <div className="quote-draft-price">
                          <strong>{money(unit * qty)}</strong>
                          {qty > 1 ? <small>{money(unit)} c/u</small> : null}
                        </div>
                        <div className="quote-draft-actions">
                          <IconButton label={`Ajustar ${item.name}`} onClick={() => setItemEditor({ open: true, item })}>
                            <Pencil size={16} />
                          </IconButton>
                          <IconButton label={`Quitar ${item.name}`} variant="danger" onClick={() => removeItem(item.id)}>
                            <Trash2 size={16} />
                          </IconButton>
                        </div>
                      </div>
                    </article>
                  );
                })}
                <button type="button" className="add-product-row" onClick={() => setItemEditor({ open: true, item: null })}>
                  <Plus size={17} aria-hidden="true" /> Agregar otro producto
                </button>
              </div>
            )}
          </section>

          <details className="card more-options">
            <summary>
              <span>
                <strong>Más opciones</strong>
                <small>Descuento para esta cotización</small>
              </span>
              <ChevronDown size={18} aria-hidden="true" />
            </summary>
            <div className="more-options-body">
              <label className="field" htmlFor="quote-discount">
                <span className="field-label">Descuento del pedido</span>
                <span className="input-suffix-wrap">
                  <input
                    id="quote-discount"
                    className="input"
                    type="number"
                    min="0"
                    max="90"
                    step="0.5"
                    value={draft.discountPct}
                    onChange={(e) => setField('discountPct', Math.min(90, Math.max(0, Number(e.target.value) || 0)))}
                  />
                  <span className="input-suffix">%</span>
                </span>
                <span className="field-hint">Opcional. Se aplica al subtotal de todos los productos.</span>
              </label>
            </div>
          </details>
        </div>

        <aside className="quote-builder-side">
          <section className="card summary-card quote-builder-summary">
            <header className="card-head card-head-compact">
              <div>
                <h2>Resumen</h2>
                <p>{items.length} {items.length === 1 ? 'producto' : 'productos'} · {totals.units} u.</p>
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
                <span>Total</span>
                <strong>{money(totals.total)}</strong>
              </div>
              {brand.showVes && draftRate > 0 ? (
                <div className="summary-ves-line">
                  <span>En {brand.vesLabel || 'Bs.'}</span>
                  <strong>{formatVes(totals.total * draftRate, brand.vesLabel)}</strong>
                </div>
              ) : null}
            </div>
            <Button variant="primary" icon={Save} onClick={handleSave} loading={saving} className="btn-full quote-save-btn">
              {isEdit ? 'Guardar cambios' : 'Guardar y revisar cotización'}
            </Button>
            <p className="form-hint">
              Después podrás enviarla por WhatsApp. El pedido y su seguimiento solo se crean cuando el cliente la aprueba.
            </p>
          </section>
        </aside>
      </div>

      <div className="save-bar">
        <div className="save-bar-copy">
          <small>{isEdit ? 'Editando cotización' : 'Nueva cotización'}</small>
          <strong>{money(totals.total)} · {items.length} {items.length === 1 ? 'producto' : 'productos'}</strong>
        </div>
        <div className="save-bar-actions">
          <Button variant="ghost" onClick={requestLeave} disabled={saving}>
            Cancelar
          </Button>
          <Button variant="primary" icon={Save} onClick={handleSave} loading={saving}>
            {isEdit ? 'Guardar cambios' : 'Guardar y revisar'}
          </Button>
        </div>
      </div>

      <ItemEditor
        open={itemEditor.open}
        item={itemEditor.item}
        defaultName={`Producto ${items.length + 1}`}
        onClose={() => setItemEditor({ open: false, item: null })}
        onSave={handleItemSave}
      />

      <ConfirmDialog
        open={pendingNav !== null}
        title="¿Descartar cambios?"
        message="Tienes cambios sin guardar en esta cotización. Si sales ahora, se perderán."
        confirmLabel="Salir sin guardar"
        cancelLabel="Seguir editando"
        onCancel={() => setPendingNav(null)}
        onConfirm={() => {
          const target = pendingNav;
          setPendingNav(null);
          setDirty(false);
          navigateAllowing(target);
        }}
      />
    </div>
  );
}
