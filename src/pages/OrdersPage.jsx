import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ClipboardList,
  Columns3,
  List,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppProvider.jsx';
import { Button, EmptyState, Segmented } from '../components/ui.jsx';
import OrderCard from '../components/OrderCard.jsx';
import {
  getPriority,
  getProductionStatus,
  PAYMENT_STATUSES,
  PRIORITIES,
  PRODUCTION_STATUSES,
} from '../js/constants.js';
import { filterOrders, sortOrders } from '../js/orderMath.js';

const PAYMENT_FILTERS = [
  { id: 'todos', label: 'Todos los cobros' },
  { id: 'pendiente', label: 'Pendientes de cobro' },
  ...PAYMENT_STATUSES.map((status) => ({ id: status.id, label: status.label })),
];

export default function OrdersPage({ onNavigate, onNewQuote, query = {} }) {
  const { orders } = useApp();
  const initialProduction = PRODUCTION_STATUSES.some((s) => s.id === query.etapa) ? query.etapa : 'todos';
  const initialPayment =
    query.cobro === 'pendiente' ? 'pendiente' : PAYMENT_STATUSES.some((s) => s.id === query.cobro) ? query.cobro : 'todos';
  const initialPriority = PRIORITIES.some((p) => p.id === query.prioridad) ? query.prioridad : 'todos';

  const [search, setSearch] = useState('');
  const [view, setView] = useState('lista');
  const [production, setProduction] = useState(initialProduction);
  const [payment, setPayment] = useState(initialPayment);
  const [priority, setPriority] = useState(initialPriority);

  const hasFilters = search.trim() || production !== 'todos' || payment !== 'todos' || priority !== 'todos';

  const visibleOrders = useMemo(() => {
    const base = payment === 'pendiente' ? orders.filter((o) => o.paymentStatus !== 'pagado') : orders;
    return sortOrders(
      filterOrders(base, {
        search,
        production,
        payment: payment === 'pendiente' ? 'todos' : payment,
        priority,
      })
    );
  }, [orders, search, production, payment, priority]);

  function clearFilters() {
    setSearch('');
    setProduction('todos');
    setPayment('todos');
    setPriority('todos');
  }

  return (
    <div className="page page-orders">
      <header className="page-head">
        <div>
          <span className="eyebrow">Producción y cobros</span>
          <h1>Pedidos</h1>
          <p>
            {orders.length
              ? `${orders.length} ${orders.length === 1 ? 'pedido registrado' : 'pedidos registrados'} · ${visibleOrders.length} visibles`
              : 'Aquí vivirán todos los pedidos del taller.'}
          </p>
        </div>
        <div className="page-head-actions">
          <Segmented
            ariaLabel="Vista de pedidos"
            value={view}
            onChange={setView}
            options={[
              { value: 'lista', label: 'Lista', icon: List },
              { value: 'tablero', label: 'Tablero', icon: Columns3 },
            ]}
          />
          <Button variant="primary" icon={Plus} onClick={onNewQuote} className="desktop-action">
            Nueva cotización
          </Button>
        </div>
      </header>

      <section className="filter-bar card" aria-label="Buscar y filtrar pedidos">
        <label className="search-box" htmlFor="orders-search">
          <Search size={18} aria-hidden="true" />
          <input
            id="orders-search"
            type="search"
            placeholder="Buscar por cliente, pedido, producto o nota..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search ? (
            <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="Limpiar búsqueda">
              <X size={16} />
            </button>
          ) : null}
        </label>
        <div className="filter-selects">
          <label className="select-wrap">
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span className="sr-only">Filtrar por etapa</span>
            <select value={production} onChange={(e) => setProduction(e.target.value)} aria-label="Filtrar por etapa">
              <option value="todos">Todas las etapas</option>
              {PRODUCTION_STATUSES.map((stage) => (
                <option key={stage.id} value={stage.id}>
                  {stage.label}
                </option>
              ))}
            </select>
          </label>
          <label className="select-wrap">
            <span className="sr-only">Filtrar por cobro</span>
            <select value={payment} onChange={(e) => setPayment(e.target.value)} aria-label="Filtrar por cobro">
              {PAYMENT_FILTERS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="select-wrap">
            <span className="sr-only">Filtrar por prioridad</span>
            <select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Filtrar por prioridad">
              <option value="todos">Toda prioridad</option>
              {PRIORITIES.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {hasFilters ? (
            <button type="button" className="filter-clear" onClick={clearFilters}>
              <X size={14} aria-hidden="true" /> Limpiar
            </button>
          ) : null}
        </div>
      </section>

      {orders.length === 0 ? (
        <section className="card">
          <EmptyState
            icon={ClipboardList}
            title="Aún no hay pedidos aprobados"
            text="Los pedidos aparecen aquí cuando apruebas una cotización enviada al cliente. Desde ese momento gestionas producción, cobro y prioridad."
            action={
              <Button variant="primary" icon={Plus} onClick={onNewQuote}>
                Nueva cotización
              </Button>
            }
          />
        </section>
      ) : visibleOrders.length === 0 ? (
        <section className="card">
          <EmptyState
            icon={Search}
            title="Sin resultados"
            text="Ningún pedido coincide con la búsqueda o filtros actuales."
            action={
              <Button variant="secondary" onClick={clearFilters}>
                Limpiar filtros
              </Button>
            }
          />
        </section>
      ) : view === 'lista' ? (
        <div className="orders-grid">
          {visibleOrders.map((order) => (
            <OrderCard key={order.id} order={order} onClick={() => onNavigate(`/pedidos/${order.id}`)} />
          ))}
        </div>
      ) : (
        <div className="board-scroll">
          <div className="board">
            {PRODUCTION_STATUSES.map((stage) => {
              const columnOrders = visibleOrders.filter((order) => order.productionStatus === stage.id);
              return (
                <section key={stage.id} className={`board-column board-column-${stage.tone}`}>
                  <header className="board-column-head">
                    <span className="board-column-title">
                      <span className={`stage-dot tone-${stage.tone}`} aria-hidden="true" />
                      <strong>{stage.label}</strong>
                    </span>
                    <span className="board-column-count">{columnOrders.length}</span>
                  </header>
                  <div className="board-column-body">
                    {columnOrders.length ? (
                      columnOrders.map((order) => (
                        <OrderCard
                          key={order.id}
                          order={order}
                          compact
                          onClick={() => onNavigate(`/pedidos/${order.id}`)}
                        />
                      ))
                    ) : (
                      <p className="board-empty">Sin pedidos</p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
