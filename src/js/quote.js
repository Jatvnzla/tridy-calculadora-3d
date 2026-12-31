import { formatMoney, formatVes } from './calculator.js';
import { computeOrderTotals } from './orderMath.js';

export function formatOrderNumber(orderNumber) {
  if (orderNumber === null || orderNumber === undefined || orderNumber === '') return '#----';
  const n = Number(orderNumber);
  if (!Number.isFinite(n)) return '#----';
  return `#${String(Math.trunc(n)).padStart(4, '0')}`;
}

/**
 * Cotización completa de un pedido: todos los productos en un solo mensaje,
 * sin exponer costos internos, mano de obra ni márgenes.
 */
export function buildQuoteMessage(order, items = [], brand = {}, rateInfo = null) {
  const totals = computeOrderTotals(items, order?.discountPct);
  const currency = order?.currency || brand?.workingCurrency || 'EUR';
  const vesRate = Number(rateInfo?.rate ?? brand?.vesRate ?? 0);
  const money = (value) => formatMoney(value, currency);
  const biz = (brand?.name || 'TRiDY').trim();
  const title = (order?.title || '').trim();
  const client = (order?.clientName || '').trim();
  const lines = [];

  lines.push(`*Cotización · ${biz}*`);
  if (brand?.tagline) lines.push(`_${String(brand.tagline).trim()}_`);
  lines.push('');
  lines.push(
    client
      ? `Hola *${client}*, aquí tienes el presupuesto de tu pedido:`
      : 'Aquí tienes el presupuesto de tu pedido:'
  );
  const number = order?.quoteNumber ?? order?.orderNumber ?? order?.number;
  const numberLabel = number === null || number === undefined || number === '' ? '' : ` ${formatOrderNumber(number)}`;
  lines.push(`🧾 *Cotización${numberLabel}*${title ? ` · ${title}` : ''}`);
  lines.push('');
  lines.push('*Productos*');
  if (!items.length) {
    lines.push('• Sin productos');
  } else {
    items.forEach((item, idx) => {
      const qty = Math.max(1, Math.round(Number(item.quantity) || 1));
      const unit = Math.max(0, Number(item?.summary?.unitFinalPrice) || 0);
      const name = (item.name || 'Producto').trim();
      if (qty > 1) {
        lines.push(`${idx + 1}. *${name}* ×${qty} — *${money(unit * qty)}*`);
        lines.push(`   ${money(unit)} c/u`);
      } else {
        lines.push(`${idx + 1}. *${name}* — *${money(unit)}*`);
      }
      const included = (item?.config?.extrasNote || '').trim();
      if (included) lines.push(`   _Incluye: ${included}_`);
    });
  }
  lines.push('');
  if (totals.discountAmount > 0) {
    lines.push(`Subtotal: ${money(totals.subtotal)}`);
    lines.push(`Descuento (${totals.discountPct}%): -${money(totals.discountAmount)}`);
  }
  lines.push(`💰 *Total: ${money(totals.total)}*`);
  if (brand?.showVes && vesRate > 0) {
    const label = brand?.vesLabel || 'Bs.';
    lines.push(`💵 *En ${label}:* ${formatVes(totals.total * vesRate, label)}`);
    lines.push(`_Referencia a tasa ${vesRate.toFixed(2)} Bs./${currency}_`);
  }
  const paymentDetails = String(brand?.paymentDetails || '').trim();
  if (paymentDetails) {
    lines.push('');
    lines.push('💳 *Datos para el pago:*');
    lines.push(paymentDetails);
  }
  lines.push('');
  lines.push(`📦 ${totals.units} ${totals.units === 1 ? 'unidad' : 'unidades'} en total`);
  if (brand?.quoteFooter) {
    lines.push('');
    lines.push(`_${String(brand.quoteFooter).trim()}_`);
  }
  if (brand?.instagram) lines.push(`Instagram: ${String(brand.instagram).trim()}`);

  return lines.join('\n');
}

// Alias de compatibilidad con el nombre anterior.
export const buildOrderQuote = buildQuoteMessage;
