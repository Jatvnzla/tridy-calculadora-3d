import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronDown,
  Clock,
  Copy,
  ExternalLink,
  Lock,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Printer,
  Save,
  Trash2,
  User,
  Weight,
} from 'lucide-react';
import { useApp } from '../context/AppProvider.jsx';
import { Badge, Button, ConfirmDialog, EmptyState, IconButton } from '../components/ui.jsx';
import ItemEditor from './ItemEditor.jsx';
import { formatDuration, formatMoney, formatVes } from '../js/calculator.js';
import {
  getPaymentStatus,
  getPriority,
  getProductionStatus,
  PAYMENT_STATUSES,
  PRIORITIES,
  PRODUCTION_STATUSES,
} from '../js/constants.js';
import {
  computeOrderTotals,
  getStatusIndex,
  isOrderOverdue,
  getItemUnitPrice,
} from '../js/orderMath.js';
import { buildOrderQuote, formatOrderNumber } from '../js/quote.js';
import { getQuoteRate } from '../js/currency.js';
import { formatDateTime, formatDueDate } from '../lib/format.js';
import { copyToClipboard, openWhatsapp, safeExternalUrl, whatsappPhone } from '../lib/browser.js';

function draftFromOrder(order) {
  if (!order) {
    return {
      id: crypto.randomUUID(),
      clientName: '',
      clientPhone: '',
      title: '',
      notes: '',
      productionStatus: 'por_hacer',
      paymentStatus: 'por_cobrar',
      priority: 'normal',
      dueDate: '',
      discountPct: 0,
      deliveredAt: null,
      currency: 'EUR',
      rateSource: 'eur_bcv',
      initialRate: 0,
      lockedRate: null,
      lockedRateSource: null,
      lockedRateAt: null,
      lockedTotalVes: null,
      createdAt: '',
      orderNumber: null,
    };
  }
  return {
    id: order.id,
    clientName: order.clientName || '',
    clientPhone: order.clientPhone || '',
    title: order.title || '',
    notes: order.notes || '',
    productionStatus: order.productionStatus || 'por_hacer',
    paymentStatus: order.paymentStatus || 'por_cobrar',
    priority: order.priority || 'normal',
    dueDate: order.dueDate || '',
    discountPct: Number(order.discountPct) || 0,
    deliveredAt: order.deliveredAt || null,
    currency: order.currency || 'EUR',
    rateSource: order.rateSource || 'eur_bcv',
    initialRate: Number(order.initialRate) || 0,
    lockedRate: order.lockedRate ?? null,
    lockedRateSource: order.lockedRateSource || null,
    lockedRateAt: order.lockedRateAt || null,
    lockedTotalVes: order.lockedTotalVes ?? null,
    createdAt: order.createdAt || '',
    orderNumber: order.orderNumber ?? null,
  };
}

function StatusControl({ values, onChange, busy = false }) {
  const stage = getProductionStatus(values.productionStatus);
  const currentIndex = getStatusIndex(values.productionStatus);
  return (
    <section className="card status-card">
      <header className="card-head">
        <div>
          <span className="eyebrow">Seguimiento</span>
          <h2>Estado del pedido</h2>
          <p>{stage.hint}</p>
        </div>
        {busy ? <span className="saving-pill">Guardando…</span> : null}
      </header>

      <div className="status-group">
        <span className="status-group-label">Producción</span>
        <div className="stage-stepper" role="group" aria-label="Etapa de producción">
          {PRODUCTION_STATUSES.map((item, idx) => {
            const active = item.id === values.productionStatus;
            const done = idx < currentIndex;
            return (
              <button
                key={item.id}
                type="button"
                className={`stage-step ${active ? 'active' : ''} ${done ? 'done' : ''}`}
                aria-pressed={active}
                onClick={() => onChange({ productionStatus: item.id })}
              >
                <span className={`stage-step-dot tone-${item.tone}`} aria-hidden="true">
                  {done ? <Check size={12} /> : null}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="status-groups-row">
        <div className="status-group">
          <span className="status-group-label">Cobro</span>
          <div className="choice-row" role="group" aria-label="Estado de cobro">
            {PAYMENT_STATUSES.map((item) => {
              const active = item.id === values.paymentStatus;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`choice-chip choice-${item.tone} ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  onClick={() => onChange({ paymentStatus: item.id })}
                >
                  <span className="choice-dot" aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="status-group">
          <span className="status-group-label">Prioridad</span>
          <div className="choice-row" role="group" aria-label="Prioridad del pedido">
            {PRIORITIES.map((item) => {
              const active = item.id === values.priority;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`choice-chip choice-${item.tone} ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  onClick={() => onChange({ priority: item.id })}
                >
                  <span className="choice-dot" aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export function ItemCard({ item, index, editing, expanded, onToggleExpand, onEdit, onDuplicate, onRemove, currency = 'EUR' }) {
  const summary = item.summary || {};
  const money = (value) => formatMoney(value, currency);
  const qty = Math.max(1, Number(item.quantity) || 1);
  const unit = getItemUnitPrice(item);
  const designUrl = safeExternalUrl(item.config?.sourceUrl);
  return (
    <article className="order-item">
      <div className="order-item-main">
        <span className="item-index" aria-hidden="true">
          {String(index + 1).padStart(2, '0')}
        </span>
        <div className="order-item-copy">
          <div className="order-item-title-row">
            <h3>{item.name}</h3>
            <span className="qty-pill">×{qty}</span>
          </div>
          <div className="order-item-meta">
            {summary.totalGrams !== undefined ? (
              <span>
                <Weight size={13} aria-hidden="true" /> {Number(summary.totalGrams || 0).toFixed(1)} g /u
              </span>
            ) : null}
            {summary.totalHours !== undefined ? (
              <span>
                <Clock size={13} aria-hidden="true" /> {formatDuration(Number(summary.totalHours || 0) * 3600)} /u
              </span>
            ) : null}
            {summary.printerName ? (
              <span>
                <Printer size={13} aria-hidden="true" /> {summary.printerName}
              </span>
            ) : null}
          </div>
        </div>
        <div className="order-item-price">
          <strong>{money(unit * qty)}</strong>
          {qty > 1 ? <small>{money(unit)} c/u</small> : null}
        </div>
      </div>
      {item.config?.extrasNote ? <p className="order-item-note">Incluye: {item.config.extrasNote}</p> : null}
      <div className="order-item-actions">
        <div className="order-item-action-left">
          <button
            type="button"
            className={`text-btn ${expanded ? 'open' : ''}`}
            onClick={onToggleExpand}
            aria-expanded={expanded}
          >
            <ChevronDown size={15} aria-hidden="true" />
            {expanded ? 'Ocultar desglose' : 'Ver desglose interno'}
          </button>
          {designUrl ? (
            <a
              className="design-link"
              href={designUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={`Abrir diseño original: ${designUrl}`}
            >
              <ExternalLink size={14} aria-hidden="true" />
              Abrir diseño
            </a>
          ) : null}
        </div>
        {editing ? (
          <div className="order-item-buttons">
            <IconButton label={`Editar ${item.name}`} onClick={onEdit}>
              <Pencil size={16} />
            </IconButton>
            <IconButton label={`Duplicar ${item.name}`} onClick={onDuplicate}>
              <Copy size={16} />
            </IconButton>
            <IconButton label={`Quitar ${item.name}`} variant="danger" onClick={onRemove}>
              <Trash2 size={16} />
            </IconButton>
          </div>
        ) : null}
      </div>
      {expanded ? (
        <div className="item-breakdown">
          <div className="breakdown-grid">
            <span>
              Material <strong>{money(summary.materialCost || 0)}</strong>
            </span>
            <span>
              Máquina y luz <strong>{money(summary.machineCost || 0)}</strong>
            </span>
            <span>
              Mano de obra <strong>{money(summary.laborCost || 0)}</strong>
            </span>
            <span>
              Extras <strong>{money(summary.extrasCost || 0)}</strong>
            </span>
            <span>
              Riesgo ({Number(summary.failurePct || 0)}%) <strong>{money(summary.riskCost || 0)}</strong>
            </span>
            <span>
              Costo / u. <strong>{money(summary.unitBaseCost || 0)}</strong>
            </span>
          </div>
          <div className="breakdown-profit">
            <span>
              Ganancia / u. <strong>{money(summary.unitProfit || 0)}</strong>
            </span>
            <span>
              Margen <strong>{Number(summary.effectiveMarginPct || 0).toFixed(1)}%</strong>
            </span>
            <span>
              Markup <strong>{Number(summary.effectiveMarkupPct || 0).toFixed(0)}%</strong>
            </span>
            {Array.isArray(summary.filamentLines) && summary.filamentLines.length ? (
              <span className="breakdown-filaments">
                {summary.filamentLines
                  .map((l) => `${l.label || 'Material'} ${Number(l.grams || 0).toFixed(1)} g`)
                  .join(' · ')}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}

export default function OrderDetailPage({ orderId, onNavigate, registerNavGuard }) {
  const { orders, brand, liveRates, createOrUpdateQuote, quickUpdateQuote, removeQuote, pushToast } = useApp();
  const isNew = orderId === 'nuevo';
  const existing = isNew ? null : orders.find((order) => order.id === orderId) || null;
  const [draft, setDraft] = useState(() => draftFromOrder(existing));
  const [items, setItems] = useState(() => (existing?.items || []).map((item) => ({ ...item })));
  const [editing, setEditing] = useState(isNew);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const [itemEditor, setItemEditor] = useState({ open: false, item: null });
  const [expandedId, setExpandedId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pendingNav, setPendingNav] = useState(null);
  const [pendingUnlock, setPendingUnlock] = useState(null);
  const bypassGuardRef = useRef(false);

  // Reinicia al cambiar de pedido.
  useEffect(() => {
    const current = isNew ? null : orders.find((order) => order.id === orderId) || null;
    setDraft(draftFromOrder(current));
    setItems((current?.items || []).map((item) => ({ ...item })));
    setEditing(isNew);
    setDirty(false);
    setFormError('');
    setItemEditor({ open: false, item: null });
    setExpandedId(null);
    setPendingNav(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  // En modo lectura, refleja cambios rápidos de estado u otra pestaña.
  useEffect(() => {
    if (!existing || editing) return;
    setDraft((prev) => ({ ...draftFromOrder(existing), priority: existing.priority }));
    setItems(existing.items.map((item) => ({ ...item })));
  }, [existing?.updatedAt, existing?.orderNumber, editing]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!dirty) {
      registerNavGuard?.(null);
      return undefined;
    }
    registerNavGuard?.((target) => {
      if (bypassGuardRef.current) return true;
      if (!isNew && target === `/pedidos/${orderId}`) return true;
      setPendingNav(target);
      return false;
    });
    return () => registerNavGuard?.(null);
  }, [dirty, isNew, orderId, registerNavGuard]);

  useEffect(() => {
    if (!dirty) return undefined;
    function onBeforeUnload(event) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    if (!isNew && !existing) {
      // El pedido pudo eliminarse o el enlace no es válido.
    }
  }, [isNew, existing]);

  const totals = useMemo(() => computeOrderTotals(items, draft.discountPct), [items, draft.discountPct]);
  const rateInfo = useMemo(() => getQuoteRate(draft, brand, liveRates), [draft, brand, liveRates]);
  const currency = draft.currency || brand.workingCurrency || 'EUR';
  const money = (value) => formatMoney(value, currency);
  const quoteText = useMemo(() => buildOrderQuote(draft, items, brand, rateInfo), [draft, items, brand, rateInfo]);
  const overdue = isOrderOverdue(draft);
  const phoneDigits = whatsappPhone(draft.clientPhone);
  const targetPhone = phoneDigits || whatsappPhone(brand.whatsapp);
  const hasClientPhone = Boolean(phoneDigits);

  function setField(field, value) {
    setDraft((prev) => ({ ...prev, [field]: value }));
    setDirty(true);
    setFormError('');
  }

  function submitQuickUpdate(patch, successMessage = '') {
    if (!existing || quickBusy) return;
    setQuickBusy(true);
    setDraft((prev) => ({ ...prev, ...patch }));
    quickUpdateQuote(orderId, patch)
      .then(() =>
        pushToast(
          successMessage ||
            (patch.productionStatus === 'entregado' ? 'Pedido marcado como entregado' : 'Pedido actualizado')
        )
      )
      .catch((err) => {
        setDraft(draftFromOrder(existing));
        pushToast(err?.message || 'No se pudo actualizar el pedido', 'error');
      })
      .finally(() => setQuickBusy(false));
  }

  function lockFieldsFor(base, totalNow) {
    const info = getQuoteRate(base, brand, liveRates);
    return {
      lockedRate: info.rate,
      lockedRateSource: info.source,
      lockedRateAt: new Date().toISOString(),
      lockedTotalVes: Math.round(totalNow * info.rate * 100) / 100,
    };
  }

  function handleStatusChange(patch) {
    const payingNow = patch.paymentStatus && ['abonado', 'pagado'].includes(patch.paymentStatus);
    const unlocking =
      patch.paymentStatus === 'por_cobrar' &&
      Number(draft.lockedRate) > 0 &&
      ['abonado', 'pagado'].includes(draft.paymentStatus);
    if (editing) {
      if (unlocking) {
        setPendingUnlock({ ...patch, __editing: true });
        return;
      }
      let local = { ...patch };
      if (payingNow && !(Number(draft.lockedRate) > 0)) local = { ...local, ...lockFieldsFor(draft, totals.total) };
      setDraft((prev) => ({ ...prev, ...local }));
      setDirty(true);
      return;
    }
    if (!existing || quickBusy) return;
    if (unlocking) {
      setPendingUnlock(patch);
      return;
    }
    let outgoing = { ...patch };
    if (payingNow && !(Number(existing.lockedRate) > 0)) outgoing = { ...outgoing, ...lockFieldsFor(existing, totals.total) };
    let message = '';
    if (patch.paymentStatus === 'abonado') message = 'Pago abonado: tasa de cambio congelada';
    if (patch.paymentStatus === 'pagado') message = 'Pedido pagado: tasa de cambio congelada';
    submitQuickUpdate(outgoing, message);
  }

  function confirmUnlock() {
    if (!pendingUnlock) return;
    const { __editing, ...patch } = pendingUnlock;
    setPendingUnlock(null);
    const clear = { lockedRate: null, lockedRateSource: null, lockedRateAt: null, lockedTotalVes: null };
    if (__editing) {
      setDraft((prev) => ({ ...prev, ...patch, ...clear }));
      setDirty(true);
      return;
    }
    submitQuickUpdate({ ...patch, ...clear }, 'Tasa descongelada: el pedido vuelve a usar la tasa vigente');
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
    setFormError('');
  }

  function duplicateItem(item) {
    const copy = {
      ...item,
      id: crypto.randomUUID(),
      name: `${item.name} (copia)`,
      config: JSON.parse(JSON.stringify(item.config || {})),
      summary: JSON.parse(JSON.stringify(item.summary || {})),
    };
    setItems((prev) => [...prev, copy]);
    setDirty(true);
    pushToast('Producto duplicado');
  }

  function removeItem(id) {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setDirty(true);
  }

  function resetFromExisting() {
    setDraft(draftFromOrder(existing));
    setItems(existing ? existing.items.map((item) => ({ ...item })) : []);
    setDirty(false);
    setFormError('');
  }

  function navigateAllowing(path, options) {
    bypassGuardRef.current = true;
    onNavigate(path, options);
    setTimeout(() => {
      bypassGuardRef.current = false;
    }, 0);
  }

  async function handleSave() {
    if (!draft.clientName.trim()) {
      setFormError('Escribe el nombre del cliente para guardar el pedido.');
      return;
    }
    if (items.length === 0) {
      setFormError('Agrega al menos un producto al pedido.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        ...draft,
        clientName: draft.clientName.trim(),
        clientPhone: draft.clientPhone.trim(),
        title: draft.title.trim(),
        notes: draft.notes.trim(),
        discountPct: Math.min(90, Math.max(0, Number(draft.discountPct) || 0)),
        id: draft.id || crypto.randomUUID(),
      };
      if (Number(payload.lockedRate) > 0 && ['abonado', 'pagado'].includes(payload.paymentStatus)) {
        payload.lockedTotalVes = Math.round(totals.total * Number(payload.lockedRate) * 100) / 100;
      }
      const saved = await createOrUpdateQuote(payload, items, { isNew });
      setDraft((prev) => ({ ...prev, ...saved, orderNumber: saved.orderNumber, createdAt: saved.createdAt }));
      setDirty(false);
      setEditing(false);
      pushToast(isNew ? `Pedido ${formatOrderNumber(saved.orderNumber)} creado` : 'Cambios guardados');
      if (isNew) {
        navigateAllowing(`/pedidos/${saved.id}`, { replace: true });
      }
    } catch (err) {
      setFormError(err?.message || 'No se pudo guardar el pedido. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await removeQuote(orderId);
      setConfirmDelete(false);
      setDirty(false);
      pushToast('Pedido eliminado');
      navigateAllowing('/pedidos', { replace: true });
    } catch (err) {
      pushToast(err?.message || 'No se pudo eliminar el pedido', 'error');
      setDeleting(false);
    }
  }

  async function handleCopyQuote() {
    if (!items.length) {
      pushToast('Agrega productos antes de copiar la cotización', 'error');
      return;
    }
    const ok = await copyToClipboard(quoteText);
    pushToast(ok ? 'Cotización copiada al portapapeles' : 'No se pudo copiar el texto', ok ? 'success' : 'error');
  }

  function handleSendQuote() {
    if (!items.length) {
      pushToast('Agrega productos antes de enviar la cotización', 'error');
      return;
    }
    openWhatsapp(quoteText, targetPhone);
    if (!hasClientPhone && brand.whatsapp) {
      pushToast('El cliente no tiene teléfono; se abrió el WhatsApp del negocio para reenviar.');
    }
  }

  if (!isNew && !existing) {
    return (
      <div className="page">
        <button type="button" className="back-link" onClick={() => onNavigate('/pedidos')}>
          <ArrowLeft size={17} aria-hidden="true" /> Volver a pedidos
        </button>
        <section className="card">
          <EmptyState
            icon={AlertTriangle}
            title="Pedido no encontrado"
            text="Puede que se haya eliminado o que el enlace ya no sea válido."
            action={
              <Button variant="primary" onClick={() => onNavigate('/pedidos')}>
                Ir a pedidos
              </Button>
            }
          />
        </section>
      </div>
    );
  }

  return (
    <div className={`page page-order-detail ${editing ? 'has-save-bar' : ''}`}>
      <button
        type="button"
        className="back-link"
        onClick={() => onNavigate(isNew ? '/pedidos' : `/pedidos/${orderId}`)}
      >
        <ArrowLeft size={17} aria-hidden="true" /> {editing ? 'Volver' : 'Todos los pedidos'}
      </button>

      <header className="order-detail-head">
        <div className="order-detail-title">
          <div className="order-detail-kicker">
            <span className="eyebrow">
              {isNew ? 'Nuevo pedido' : `Pedido ${formatOrderNumber(draft.orderNumber)}`}
            </span>
            {!isNew && draft.createdAt ? <span className="muted-dot">Creado {formatDateTime(draft.createdAt)}</span> : null}
          </div>
          <h1>{draft.clientName || (isNew ? 'Nuevo pedido' : 'Cliente sin nombre')}</h1>
          <p>{draft.title || (editing ? 'Completa los datos del cliente y agrega sus productos.' : 'Sin descripción del pedido.')}</p>
        </div>
        <div className="order-detail-actions">
          {!editing ? (
            <>
              <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>
                Editar pedido
              </Button>
              <IconButton label="Eliminar pedido" variant="danger" onClick={() => setConfirmDelete(true)}>
                <Trash2 size={18} />
              </IconButton>
            </>
          ) : (
            <>
              <Button
                variant="ghost"
                onClick={() => {
                  if (dirty) setPendingNav(isNew ? '/pedidos' : `/pedidos/${orderId}`);
                  else if (isNew) onNavigate('/pedidos');
                  else {
                    resetFromExisting();
                    setEditing(false);
                  }
                }}
                disabled={saving}
              >
                Cancelar
              </Button>
              <Button variant="primary" icon={Save} onClick={handleSave} loading={saving} className="desktop-action">
                {isNew ? 'Crear pedido' : 'Guardar cambios'}
              </Button>
            </>
          )}
        </div>
      </header>

      {formError ? (
        <div className="form-error page-alert" role="alert">
          <AlertTriangle size={17} aria-hidden="true" /> {formError}
        </div>
      ) : null}

      <div className="order-detail-grid">
        <div className="order-detail-main">
          <StatusControl values={draft} onChange={handleStatusChange} busy={quickBusy} />

          {editing ? (
            <section className="card">
              <header className="card-head card-head-compact">
                <div>
                  <h2>Datos del pedido</h2>
                  <p>Información del cliente y condiciones generales.</p>
                </div>
              </header>
              <div className="form-grid form-grid-2">
                <label className="field" htmlFor="order-client">
                  <span className="field-label">
                    Cliente <span className="req">*</span>
                  </span>
                  <span className="input-icon-wrap">
                    <User size={16} aria-hidden="true" />
                    <input
                      id="order-client"
                      className="input has-icon"
                      type="text"
                      placeholder="Nombre del cliente"
                      value={draft.clientName}
                      onChange={(e) => setField('clientName', e.target.value)}
                    />
                  </span>
                </label>
                <label className="field" htmlFor="order-phone">
                  <span className="field-label">WhatsApp del cliente</span>
                  <span className="input-icon-wrap">
                    <Phone size={16} aria-hidden="true" />
                    <input
                      id="order-phone"
                      className="input has-icon"
                      type="tel"
                      inputMode="tel"
                      placeholder="Ej. 584121234567"
                      value={draft.clientPhone}
                      onChange={(e) => setField('clientPhone', e.target.value)}
                    />
                  </span>
                  <span className="field-hint">Con código de país para abrir su chat directamente.</span>
                </label>
                <label className="field form-span-2" htmlFor="order-title">
                  <span className="field-label">Nombre o referencia del pedido</span>
                  <input
                    id="order-title"
                    className="input"
                    type="text"
                    placeholder="Ej. Regalo cumpleaños, lote para tienda..."
                    value={draft.title}
                    onChange={(e) => setField('title', e.target.value)}
                  />
                </label>
                <label className="field" htmlFor="order-due">
                  <span className="field-label">
                    <CalendarDays size={14} aria-hidden="true" /> Fecha de entrega
                  </span>
                  <input
                    id="order-due"
                    className="input"
                    type="date"
                    value={draft.dueDate}
                    onChange={(e) => setField('dueDate', e.target.value)}
                  />
                </label>
                <label className="field" htmlFor="order-discount">
                  <span className="field-label">Descuento del pedido</span>
                  <span className="input-suffix-wrap">
                    <input
                      id="order-discount"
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
                  <span className="field-hint">Se aplica al subtotal de todos los productos.</span>
                </label>
                <label className="field form-span-2" htmlFor="order-notes">
                  <span className="field-label">Notas internas</span>
                  <textarea
                    id="order-notes"
                    className="textarea"
                    rows={3}
                    placeholder="Detalles de entrega, acuerdos, recordatorios..."
                    value={draft.notes}
                    onChange={(e) => setField('notes', e.target.value)}
                  />
                  <span className="field-hint">Solo las ve el equipo; no aparecen en la cotización.</span>
                </label>
              </div>
            </section>
          ) : null}

          <section className="card order-items-card">
            <header className="card-head">
              <div>
                <span className="eyebrow">Contenido</span>
                <h2>Productos del pedido</h2>
                <p>
                  {items.length
                    ? `${items.length} ${items.length === 1 ? 'producto' : 'productos'} · ${totals.units} ${totals.units === 1 ? 'unidad' : 'unidades'}`
                    : 'Agrega los productos que pidió el cliente.'}
                </p>
              </div>
              {editing && items.length > 0 ? (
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
                icon={Plus}
                title="Todavía no hay productos"
                text="Agrega uno o varios productos; cada uno con su propio cálculo y cantidad."
                action={
                  editing ? (
                    <Button variant="primary" icon={Plus} onClick={() => setItemEditor({ open: true, item: null })}>
                      Agregar primer producto
                    </Button>
                  ) : null
                }
              />
            ) : (
              <div className="order-items-list">
                {items.map((item, index) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    index={index}
                    editing={editing}
                    expanded={expandedId === item.id}
                    onToggleExpand={() => setExpandedId((prev) => (prev === item.id ? null : item.id))}
                    onEdit={() => setItemEditor({ open: true, item })}
                    onDuplicate={() => duplicateItem(item)}
                    onRemove={() => removeItem(item.id)}
                    currency={currency}
                  />
                ))}
              </div>
            )}
          </section>

          {!editing && draft.notes ? (
            <section className="card">
              <header className="card-head card-head-compact">
                <div>
                  <h2>Notas internas</h2>
                  <p>Solo visibles para el equipo.</p>
                </div>
              </header>
              <p className="notes-text">{draft.notes}</p>
            </section>
          ) : null}
        </div>

        <aside className="order-detail-side">
          <section className="card summary-card">
            <header className="card-head card-head-compact">
              <div>
                <h2>Resumen del pedido</h2>
                <p>{totals.itemCount} {totals.itemCount === 1 ? 'producto' : 'productos'} · {totals.units} u.</p>
              </div>
              {overdue ? <Badge tone="red">Vencido</Badge> : null}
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
                <span>Total del pedido</span>
                <strong>{money(totals.total)}</strong>
              </div>
              {brand.showVes && rateInfo.rate > 0 ? (
                <div className="summary-ves-line">
                  <span>En {brand.vesLabel || 'Bs.'} {rateInfo.locked ? '· tasa congelada' : ''}</span>
                  <strong>{formatVes(totals.total * rateInfo.rate, brand.vesLabel)}</strong>
                </div>
              ) : null}
            </div>
            {rateInfo.locked ? (
              <div className="rate-lock-badge">
                <Lock size={15} aria-hidden="true" />
                <span>
                  Tasa congelada: 1 {currency} = Bs. {Number(rateInfo.rate).toFixed(2)}
                  {draft.lockedRateAt ? ` · ${formatDateTime(draft.lockedRateAt)}` : ''}
                </span>
              </div>
            ) : null}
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
            {draft.dueDate ? (
              <div className="summary-due">
                <CalendarDays size={16} aria-hidden="true" />
                <span>
                  Entrega: <strong>{formatDueDate(draft.dueDate, { withYear: true })}</strong>
                </span>
              </div>
            ) : null}
            {!editing && phoneDigits ? (
              <a className="summary-contact" href={`https://wa.me/${phoneDigits}`} target="_blank" rel="noreferrer">
                <MessageCircle size={16} aria-hidden="true" /> Escribir al cliente
              </a>
            ) : null}
          </section>

          {!editing ? (
            <section className="card quote-card">
              <header className="card-head card-head-compact">
                <div>
                  <h2>Cotización para el cliente</h2>
                  <p>Todos los productos en un solo mensaje.</p>
                </div>
              </header>
              <pre className="quote-preview">{quoteText}</pre>
              <div className="quote-actions">
                <Button variant="primary" icon={MessageCircle} onClick={handleSendQuote} className="btn-full">
                  Enviar por WhatsApp
                </Button>
                <Button variant="secondary" icon={Copy} onClick={handleCopyQuote} className="btn-full">
                  Copiar texto
                </Button>
              </div>
              {!hasClientPhone ? (
                <p className="form-hint">
                  Este pedido no tiene WhatsApp de cliente; se usará el número del negocio para reenviar.
                </p>
              ) : null}
            </section>
          ) : null}
        </aside>
      </div>

      {editing ? (
        <div className="save-bar">
          <div className="save-bar-copy">
            <small>{isNew ? 'Nuevo pedido' : 'Editando pedido'}</small>
            <strong>{money(totals.total)} · {items.length} {items.length === 1 ? 'producto' : 'productos'}</strong>
          </div>
          <div className="save-bar-actions">
            <Button
              variant="ghost"
              onClick={() => {
                if (dirty) setPendingNav(isNew ? '/pedidos' : `/pedidos/${orderId}`);
                else if (isNew) onNavigate('/pedidos');
                else {
                  resetFromExisting();
                  setEditing(false);
                }
              }}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button variant="primary" icon={Save} onClick={handleSave} loading={saving}>
              {isNew ? 'Crear pedido' : 'Guardar cambios'}
            </Button>
          </div>
        </div>
      ) : null}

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
        message="Tienes cambios sin guardar en este pedido. Si sales ahora, se perderán."
        confirmLabel="Salir sin guardar"
        cancelLabel="Seguir editando"
        loading={false}
        onCancel={() => setPendingNav(null)}
        onConfirm={() => {
          const target = pendingNav;
          setPendingNav(null);
          setDirty(false);
          navigateAllowing(target);
        }}
      />

      <ConfirmDialog
        open={pendingUnlock !== null}
        title="¿Descongelar la tasa de cambio?"
        message="Este pedido ya tiene una tasa congelada por estar abonado o pagado. Si lo devuelves a Por cobrar se perderá esa tasa y volverá a usar la tasa vigente. ¿Deseas continuar?"
        confirmLabel="Descongelar y volver a Por cobrar"
        cancelLabel="Cancelar"
        tone="danger"
        onCancel={() => setPendingUnlock(null)}
        onConfirm={confirmUnlock}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="¿Eliminar este pedido?"
        message={`Se eliminará el pedido ${formatOrderNumber(draft.orderNumber)} de ${draft.clientName} junto con todos sus productos. Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar pedido"
        tone="danger"
        loading={deleting}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
