import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CircleDollarSign,
  FileText,
  Plus,
  Search,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppProvider.jsx';
import { Button, EmptyState } from '../components/ui.jsx';
import QuoteCard from '../components/QuoteCard.jsx';
import { formatMoney } from '../js/calculator.js';
import { convertAmount } from '../js/currency.js';
import { computeOrderTotals, filterQuotes, quoteStatusCounts, sortQuotes } from '../js/orderMath.js';

const FILTERS = [
  { id: 'todas', label: 'Todas' },
  { id: 'borrador', label: 'Por enviar' },
  { id: 'enviada', label: 'Enviadas' },
  { id: 'aprobada', label: 'Aprobadas' },
  { id: 'rechazada', label: 'Rechazadas' },
];

function sumTotals(quotes, status, brand, liveRates) {
  const target = brand?.workingCurrency || 'EUR';
  return quotes
    .filter((q) => q.quoteStatus === status)
    .reduce(
      (sum, q) =>
        sum + convertAmount(computeOrderTotals(q.items, q.discountPct).total, q.currency || 'EUR', target, brand, liveRates),
      0
    );
}

export default function QuotesPage({ onNavigate, onNewQuote }) {
  const { quotes, brand, liveRates } = useApp();
  const workingCurrency = brand?.workingCurrency || 'EUR';
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('todas');

  const counts = useMemo(() => quoteStatusCounts(quotes), [quotes]);
  const visible = useMemo(
    () => sortQuotes(filterQuotes(quotes, { search, status })),
    [quotes, search, status]
  );
  const hasFilters = Boolean(search.trim()) || status !== 'todas';

  function clearFilters() {
    setSearch('');
    setStatus('todas');
  }

  const stats = [
    { id: 'borrador', label: 'Por enviar', icon: FileText, tone: 'slate', sub: `${counts.borrador} ${counts.borrador === 1 ? 'borrador' : 'borradores'}` },
    { id: 'enviada', label: 'Esperando respuesta', icon: Send, tone: 'sky', sub: `${counts.enviada} ${counts.enviada === 1 ? 'enviada' : 'enviadas'}` },
    { id: 'aprobada', label: 'Aprobadas', icon: CheckCircle2, tone: 'green', sub: `${counts.aprobada} ${counts.aprobada === 1 ? 'pedido creado' : 'pedidos creados'}` },
    { id: 'rechazada', label: 'Rechazadas', icon: XCircle, tone: 'red', sub: `${counts.rechazada} ${counts.rechazada === 1 ? 'rechazada' : 'rechazadas'}` },
  ];

  return (
    <div className="page page-quotes">
      <header className="page-head">
        <div>
          <span className="eyebrow">Cotiza primero, produce después</span>
          <h1>Cotizaciones</h1>
          <p>Crea una cotización en segundos, envíala al cliente y solo cuando la apruebe se convierte en pedido.</p>
        </div>
        <Button variant="primary" icon={Plus} onClick={onNewQuote} className="desktop-action">
          Nueva cotización
        </Button>
      </header>

      {quotes.length > 0 ? (
        <>
          <section className="stats-grid quote-stats" aria-label="Resumen de cotizaciones">
            {stats.map((stat) => {
              const Icon = stat.icon;
              return (
                <button
                  key={stat.id}
                  type="button"
                  className={`stat-card ${status === stat.id ? 'stat-card-active' : ''}`}
                  onClick={() => setStatus((prev) => (prev === stat.id ? 'todas' : stat.id))}
                >
                  <span className={`stat-icon stat-icon-${stat.tone}`}>
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <span className="stat-copy">
                    <small>{stat.label}</small>
                    <strong>{formatMoney(sumTotals(quotes, stat.id, brand, liveRates), workingCurrency)}</strong>
                    <em>{stat.sub}</em>
                  </span>
                </button>
              );
            })}
          </section>

          <section className="card quotes-filter-card" aria-label="Buscar y filtrar cotizaciones">
            <label className="search-box" htmlFor="quotes-search">
              <Search size={18} aria-hidden="true" />
              <input
                id="quotes-search"
                type="search"
                placeholder="Buscar por cliente, producto o número..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search ? (
                <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="Limpiar búsqueda">
                  <X size={16} />
                </button>
              ) : null}
            </label>
            <div className="chip-row quote-filter-chips" role="group" aria-label="Filtrar por estado">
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
        </>
      ) : null}

      {quotes.length === 0 ? (
        <section className="card">
          <EmptyState
            icon={CircleDollarSign}
            title="Cotiza en segundos"
            text="Pega el enlace del modelo o sube tu archivo .3mf. La app completa gramos, tiempo y precio; tú solo revisas, envías y esperas la aprobación."
            action={
              <Button variant="primary" icon={Plus} onClick={onNewQuote}>
                Crear mi primera cotización
              </Button>
            }
          />
        </section>
      ) : visible.length === 0 ? (
        <section className="card">
          <EmptyState
            icon={Search}
            title="Sin resultados"
            text="Ninguna cotización coincide con la búsqueda o el estado seleccionado."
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
            <button type="button" className="filter-clear quote-clear-row" onClick={clearFilters}>
              <X size={14} aria-hidden="true" /> Limpiar filtros
            </button>
          ) : null}
          <div className="orders-grid">
            {visible.map((quote) => (
              <QuoteCard
                key={quote.id}
                quote={quote}
                onClick={() =>
                  onNavigate(quote.quoteStatus === 'aprobada' ? `/pedidos/${quote.id}` : `/cotizaciones/${quote.id}`)
                }
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
