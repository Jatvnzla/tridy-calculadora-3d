import { getPriorityRank, PRODUCTION_STATUSES, QUOTE_STATUSES } from './constants.js';

export function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function getItemUnitPrice(item) {
  return Math.max(0, toNumber(item?.summary?.unitFinalPrice));
}

export function getItemUnitCost(item) {
  const summary = item?.summary || {};
  if (Number.isFinite(Number(summary.unitBaseCost))) return Math.max(0, Number(summary.unitBaseCost));
  if (Number.isFinite(Number(summary.baseCostTotal)) && toNumber(item?.quantity, 1) > 0) {
    return Math.max(0, Number(summary.baseCostTotal) / toNumber(item.quantity, 1));
  }
  return 0;
}

export function computeOrderTotals(items = [], discountPct = 0) {
  const safeItems = Array.isArray(items) ? items : [];
  const discount = Math.min(90, Math.max(0, toNumber(discountPct, 0)));
  const roundMoney = (value) => Math.round((Number(value) || 0) * 100) / 100;
  let subtotal = 0;
  let totalCost = 0;
  let totalHours = 0;
  let totalGrams = 0;
  let units = 0;

  for (const item of safeItems) {
    const qty = Math.max(1, Math.round(toNumber(item?.quantity, 1)));
    const unitPrice = getItemUnitPrice(item);
    const unitCost = getItemUnitCost(item);
    subtotal += unitPrice * qty;
    totalCost += unitCost * qty;
    totalHours += Math.max(0, toNumber(item?.summary?.totalHours)) * qty;
    totalGrams += Math.max(0, toNumber(item?.summary?.totalGrams)) * qty;
    units += qty;
  }

  subtotal = roundMoney(subtotal);
  totalCost = roundMoney(totalCost);
  const discountAmount = roundMoney(subtotal * (discount / 100));
  const total = roundMoney(subtotal - discountAmount);
  const profit = roundMoney(total - totalCost);
  const marginPct = total > 0 ? (profit / total) * 100 : 0;
  const markupPct = totalCost > 0 ? (profit / totalCost) * 100 : 0;

  return {
    subtotal,
    discountPct: discount,
    discountAmount,
    total,
    totalCost,
    profit,
    marginPct,
    markupPct,
    totalHours,
    totalGrams,
    units,
    itemCount: safeItems.length,
  };
}

export function localDateISO(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isOrderOverdue(order, today = localDateISO()) {
  if (!order?.dueDate) return false;
  if (order.productionStatus === 'entregado') return false;
  return order.dueDate < today;
}

function dueTimestamp(order) {
  if (!order?.dueDate) return Number.POSITIVE_INFINITY;
  const t = new Date(`${order.dueDate}T23:59:59`).getTime();
  return Number.isFinite(t) ? t : Number.POSITIVE_INFINITY;
}

/**
 * Orden operativo: primero pendientes por prioridad y fecha de entrega,
 * y al final los entregados (más recientes primero).
 */
export function sortOrders(orders = []) {
  return [...orders].sort((a, b) => {
    const aDone = a.productionStatus === 'entregado';
    const bDone = b.productionStatus === 'entregado';
    if (aDone !== bDone) return aDone ? 1 : -1;
    if (aDone && bDone) {
      const aT = new Date(a.deliveredAt || a.updatedAt || 0).getTime() || 0;
      const bT = new Date(b.deliveredAt || b.updatedAt || 0).getTime() || 0;
      return bT - aT;
    }
    const p = getPriorityRank(a.priority) - getPriorityRank(b.priority);
    if (p !== 0) return p;
    const d = dueTimestamp(a) - dueTimestamp(b);
    if (d !== 0) return d;
    return (new Date(a.createdAt || 0).getTime() || 0) - (new Date(b.createdAt || 0).getTime() || 0);
  });
}

export function getStatusIndex(id) {
  const idx = PRODUCTION_STATUSES.findIndex((s) => s.id === id);
  return idx >= 0 ? idx : 0;
}

export function filterOrders(orders = [], { search = '', production = 'todos', payment = 'todos', priority = 'todos' } = {}) {
  const normalize = (value) =>
    String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const q = normalize(search.trim());
  return orders.filter((order) => {
    if (production !== 'todos' && order.productionStatus !== production) return false;
    if (payment !== 'todos' && order.paymentStatus !== payment) return false;
    if (priority !== 'todos' && order.priority !== priority) return false;
    if (!q) return true;
    const haystack = normalize([
      order.clientName,
      order.title,
      order.notes,
      order.clientPhone,
      String(order.orderNumber ?? ''),
      order.orderNumber !== null && order.orderNumber !== undefined
        ? `#${String(Math.trunc(Number(order.orderNumber))).padStart(4, '0')}`
        : '',
      ...(order.items || []).map((it) => it.name),
    ].join(' '));
    return haystack.includes(q);
  });
}

const normalizeSearch = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/**
 * Orden de la bandeja de cotizaciones: primero las que esperan acción
 * (enviadas y borradores), luego aprobadas/rechazadas y más recientes primero.
 */
export function sortQuotes(quotes = []) {
  const rank = { enviada: 0, borrador: 1, aprobada: 2, rechazada: 3 };
  return [...quotes].sort((a, b) => {
    const ra = rank[a.quoteStatus] ?? 1;
    const rb = rank[b.quoteStatus] ?? 1;
    if (ra !== rb) return ra - rb;
    return (new Date(b.updatedAt || b.createdAt || 0).getTime() || 0) - (new Date(a.updatedAt || a.createdAt || 0).getTime() || 0);
  });
}

export function filterQuotes(quotes = [], { search = '', status = 'todas' } = {}) {
  const q = normalizeSearch(search.trim());
  return quotes.filter((quote) => {
    if (status === 'pendientes') {
      if (!['borrador', 'enviada'].includes(quote.quoteStatus)) return false;
    } else if (status !== 'todas' && quote.quoteStatus !== status) {
      return false;
    }
    if (!q) return true;
    const haystack = normalizeSearch(
      [
        quote.clientName,
        quote.clientPhone,
        String(quote.quoteNumber ?? ''),
        quote.quoteNumber !== null && quote.quoteNumber !== undefined
          ? `#${String(Math.trunc(Number(quote.quoteNumber))).padStart(4, '0')}`
          : '',
        ...(quote.items || []).map((it) => it.name),
      ].join(' ')
    );
    return haystack.includes(q);
  });
}

export function quoteStatusCounts(quotes = []) {
  const counts = Object.fromEntries(QUOTE_STATUSES.map((s) => [s.id, 0]));
  for (const quote of quotes) {
    if (counts[quote.quoteStatus] !== undefined) counts[quote.quoteStatus] += 1;
  }
  counts.pendientes = counts.borrador + counts.enviada;
  counts.todas = quotes.length;
  return counts;
}
