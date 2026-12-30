import { localDateISO, toNumber } from '../js/orderMath.js';

export function parseDateOnly(value) {
  if (!value) return null;
  const [y, m, d] = String(value).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  const date = new Date(y, m - 1, d);
  return Number.isNaN(date.getTime()) ? null : date;
}

function addDays(date, days) {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function formatDueDate(value, { withYear = false } = {}) {
  const date = parseDateOnly(value);
  if (!date) return 'Sin fecha';
  const today = parseDateOnly(localDateISO());
  const diffDays = Math.round((date.getTime() - today.getTime()) / 86400000);
  if (diffDays === 0) return 'Hoy';
  if (diffDays === 1) return 'Mañana';
  if (diffDays === -1) return 'Ayer';
  const sameYear = date.getFullYear() === today.getFullYear();
  const opts = { day: 'numeric', month: 'short' };
  if (withYear || !sameYear) opts.year = 'numeric';
  return new Intl.DateTimeFormat('es-VE', opts).format(date).replace(/\.$/, '');
}

export function formatLongDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-VE', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
}

export function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-VE', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatRateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-VE', { hour: '2-digit', minute: '2-digit' }).format(date);
}

export function formatCompactNumber(value) {
  return toNumber(value).toLocaleString('es-VE', { maximumFractionDigits: 1 });
}

export function initials(name = '') {
  const parts = String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return 'T';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function relativeShort(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return formatDateTime(date);
}

export function isSameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  );
}
