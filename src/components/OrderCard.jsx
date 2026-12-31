import { CalendarDays } from 'lucide-react';
import { useApp } from '../context/AppProvider.jsx';
import { formatMoney, formatVes } from '../js/calculator.js';
import { getQuoteRate } from '../js/currency.js';
import { getPaymentStatus, getPriority, getProductionStatus } from '../js/constants.js';
import { computeOrderTotals, isOrderOverdue } from '../js/orderMath.js';
import { formatOrderNumber } from '../js/quote.js';
import { formatDueDate } from '../lib/format.js';
import { Badge } from './ui.jsx';

export function itemsSummary(items = [], max = 2) {
  if (!items.length) return 'Sin productos todavía';
  const shown = items.slice(0, max).map((it) => `${it.name} ×${it.quantity}`);
  return items.length > max ? `${shown.join(' · ')} +${items.length - max}` : shown.join(' · ');
}

export default function OrderCard({ order, onClick, compact = false }) {
  const { brand, liveRates } = useApp();
  const stage = getProductionStatus(order.productionStatus);
  const payment = getPaymentStatus(order.paymentStatus);
  const priority = getPriority(order.priority);
  const totals = computeOrderTotals(order.items, order.discountPct);
  const overdue = isOrderOverdue(order);
  const currency = order.currency || brand.workingCurrency || 'EUR';
  const rateInfo = getQuoteRate(order, brand, liveRates);
  const ves =
    brand.showVes && rateInfo.rate > 0 ? formatVes(totals.total * rateInfo.rate, brand.vesLabel) : '';

  return (
    <button
      type="button"
      className={`order-card ${compact ? 'order-card-compact' : ''} priority-border-${priority.id}`}
      onClick={onClick}
      aria-label={`Abrir pedido ${formatOrderNumber(order.orderNumber)} de ${order.clientName}`}
    >
      <div className="order-card-head">
        <span className="order-number">{formatOrderNumber(order.orderNumber)}</span>
        <span className={`due-chip ${overdue ? 'overdue' : ''}`}>
          <CalendarDays size={13} aria-hidden="true" />
          {formatDueDate(order.dueDate)}
        </span>
      </div>
      <h3 className="order-client">{order.clientName || 'Cliente sin nombre'}</h3>
      {order.title ? <p className="order-title">{order.title}</p> : null}
      {!compact ? <p className="order-items-line">{itemsSummary(order.items)}</p> : null}
      <div className="order-badges">
        <Badge tone={stage.tone}>{stage.label}</Badge>
        <Badge tone={payment.tone}>{payment.label}</Badge>
        <Badge tone={priority.tone}>{priority.label}</Badge>
      </div>
      <div className="order-card-foot">
        <div className="order-price">
          <strong>{formatMoney(totals.total, currency)}</strong>
          {ves && !compact ? <small>{ves}</small> : null}
        </div>
        {!compact ? <span className="order-units">{totals.units} u.</span> : null}
      </div>
    </button>
  );
}
