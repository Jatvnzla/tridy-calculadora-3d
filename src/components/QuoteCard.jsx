import { useApp } from '../context/AppProvider.jsx';
import { formatMoney, formatVes } from '../js/calculator.js';
import { getQuoteStatus } from '../js/constants.js';
import { computeOrderTotals } from '../js/orderMath.js';
import { formatOrderNumber } from '../js/quote.js';
import { formatDateTime } from '../lib/format.js';
import { Badge } from './ui.jsx';
import { itemsSummary } from './OrderCard.jsx';

export default function QuoteCard({ quote, onClick }) {
  const { brand } = useApp();
  const status = getQuoteStatus(quote.quoteStatus);
  const totals = computeOrderTotals(quote.items, quote.discountPct);
  const ves =
    brand.showVes && Number(brand.vesRate) > 0
      ? formatVes(totals.total * Number(brand.vesRate), brand.vesLabel)
      : '';

  return (
    <button
      type="button"
      className={`order-card quote-card-item quote-border-${status.id}`}
      onClick={onClick}
      aria-label={`Abrir cotización ${formatOrderNumber(quote.quoteNumber)} de ${quote.clientName || 'cliente sin nombre'}`}
    >
      <div className="order-card-head">
        <span className="order-number">{formatOrderNumber(quote.quoteNumber)}</span>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <h3 className="order-client">{quote.clientName || 'Cliente sin nombre'}</h3>
      <p className="order-items-line">{itemsSummary(quote.items)}</p>
      <div className="order-card-foot">
        <div className="order-price">
          <strong>{formatMoney(totals.total)}</strong>
          {ves ? <small>{ves}</small> : null}
        </div>
        <span className="order-units">
          {totals.units} {totals.units === 1 ? 'u.' : 'u.'} · {formatDateTime(quote.updatedAt || quote.createdAt)}
        </span>
      </div>
    </button>
  );
}
