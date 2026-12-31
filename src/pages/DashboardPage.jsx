import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  CircleDollarSign,
  ClipboardList,
  Flame,
  PackageCheck,
  Plus,
  Printer,
  ReceiptText,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppProvider.jsx';
import { Button, EmptyState, Badge } from '../components/ui.jsx';
import OrderCard from '../components/OrderCard.jsx';
import { formatMoney, formatVes } from '../js/calculator.js';
import { convertQuoteAmount } from '../js/currency.js';
import {
  getPaymentStatus,
  getPriority,
  getProductionStatus,
  PRODUCTION_STATUSES,
} from '../js/constants.js';
import { computeOrderTotals, isOrderOverdue, sortOrders } from '../js/orderMath.js';
import { formatOrderNumber } from '../js/quote.js';
import { formatDueDate, formatLongDate } from '../lib/format.js';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

export default function DashboardPage({ onNavigate, onNewQuote }) {
  const { orders, brand, member, liveRates } = useApp();
  const workingCurrency = brand?.workingCurrency || 'EUR';
  const activeOrders = sortOrders(orders.filter((order) => order.productionStatus !== 'entregado'));
  const urgentCount = activeOrders.filter((order) => order.priority === 'urgente').length;
  const pendingPayments = orders
    .filter((order) => order.paymentStatus !== 'pagado')
    .map((order) => {
      const totals = computeOrderTotals(order.items, order.discountPct);
      return {
        order,
        totals,
        amountDue: convertQuoteAmount(order, totals.total, workingCurrency, brand, liveRates),
      };
    })
    .sort((a, b) => b.amountDue - a.amountDue);
  const receivable = pendingPayments.reduce((sum, entry) => sum + entry.amountDue, 0);
  const inProduction = orders.filter((order) =>
    ['en_cola', 'imprimiendo', 'post_proceso'].includes(order.productionStatus)
  ).length;
  const ready = orders.filter((order) => order.productionStatus === 'listo').length;
  const delivered = orders.filter((order) => order.productionStatus === 'entregado').length;
  const firstName = (member?.displayName || '').trim().split(/\s+/)[0];
  const maxStageCount = Math.max(
    1,
    ...PRODUCTION_STATUSES.map(
      (stage) => orders.filter((order) => order.productionStatus === stage.id).length
    )
  );

  return (
    <div className="page page-dashboard">
      <header className="page-head">
        <div>
          <span className="eyebrow">{formatLongDate(new Date())}</span>
          <h1>
            {greeting()}
            {firstName ? `, ${firstName}` : ''}
          </h1>
          <p>
            {activeOrders.length
              ? `Tienes ${activeOrders.length} ${activeOrders.length === 1 ? 'pedido activo' : 'pedidos activos'} en el taller.`
              : 'No tienes pedidos activos. Buen momento para adelantar trabajo o tomar un respiro.'}
          </p>
        </div>
        <Button variant="primary" icon={Plus} onClick={onNewQuote} className="desktop-action">
          Nueva cotización
        </Button>
      </header>

      <section className="stats-grid" aria-label="Resumen del taller">
        <button type="button" className="stat-card" onClick={() => onNavigate('/pedidos/lista')}>
          <span className="stat-icon stat-icon-lime">
            <ClipboardList size={20} aria-hidden="true" />
          </span>
          <span className="stat-copy">
            <small>Pedidos activos</small>
            <strong>{activeOrders.length}</strong>
            <em>{urgentCount > 0 ? `${urgentCount} urgente${urgentCount === 1 ? '' : 's'}` : 'Sin urgencias'}</em>
          </span>
        </button>
        <button type="button" className="stat-card" onClick={() => onNavigate('/pedidos/lista?cobro=pendiente')}>
          <span className="stat-icon stat-icon-amber">
            <Wallet size={20} aria-hidden="true" />
          </span>
          <span className="stat-copy">
            <small>Por cobrar</small>
            <strong>{formatMoney(receivable, workingCurrency)}</strong>
            <em>{pendingPayments.length} {pendingPayments.length === 1 ? 'pedido pendiente' : 'pedidos pendientes'}</em>
          </span>
        </button>
        <div className="stat-card stat-card-static">
          <span className="stat-icon stat-icon-sky">
            <Printer size={20} aria-hidden="true" />
          </span>
          <span className="stat-copy">
            <small>En producción</small>
            <strong>{inProduction}</strong>
            <em>En cola, impresión o acabado</em>
          </span>
        </div>
        <div className="stat-card stat-card-static">
          <span className="stat-icon stat-icon-green">
            <PackageCheck size={20} aria-hidden="true" />
          </span>
          <span className="stat-copy">
            <small>Listos para entregar</small>
            <strong>{ready}</strong>
            <em>{delivered} entregados en total</em>
          </span>
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="card priority-card">
          <header className="card-head">
            <div>
              <span className="eyebrow">
                <Flame size={13} aria-hidden="true" /> Cola de trabajo
              </span>
              <h2>Prioridad de hoy</h2>
              <p>Ordenados por urgencia y fecha de entrega.</p>
            </div>
            {orders.length > 0 ? (
              <Button variant="ghost" size="sm" onClick={() => onNavigate('/pedidos/lista')}>
                Ver todos <ArrowRight size={16} aria-hidden="true" />
              </Button>
            ) : null}
          </header>

          {activeOrders.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title={orders.length ? 'Todo al día' : 'Aún no hay pedidos en producción'}
              text={
                orders.length
                  ? 'No hay pedidos pendientes en producción. Los entregados están en el historial de Pedidos.'
                  : 'Cuando un cliente apruebe una cotización, aparecerá aquí para gestionar producción, cobro y prioridad.'
              }
              action={
                orders.length ? (
                  <Button variant="secondary" icon={ReceiptText} onClick={() => onNavigate('/pedidos/lista')}>
                    Ver historial
                  </Button>
                ) : (
                  <Button variant="primary" icon={Plus} onClick={onNewQuote}>
                    Nueva cotización
                  </Button>
                )
              }
            />
          ) : (
            <div className="priority-list">
              {activeOrders.slice(0, 6).map((order) => {
                const priority = getPriority(order.priority);
                const stage = getProductionStatus(order.productionStatus);
                const payment = getPaymentStatus(order.paymentStatus);
                const totals = computeOrderTotals(order.items, order.discountPct);
                const overdue = isOrderOverdue(order);
                return (
                  <button
                    type="button"
                    key={order.id}
                    className="priority-row"
                    onClick={() => onNavigate(`/pedidos/${order.id}`)}
                  >
                    <span className={`priority-flag priority-flag-${priority.id}`} aria-hidden="true" />
                    <span className="priority-main">
                      <span className="priority-title">
                        <strong>{order.clientName}</strong>
                        <span className="order-number">{formatOrderNumber(order.orderNumber)}</span>
                      </span>
                      <span className="priority-sub">
                        {order.title || `${order.items.length} ${order.items.length === 1 ? 'producto' : 'productos'}`}
                      </span>
                    </span>
                    <span className="priority-badges">
                      <Badge tone={priority.tone}>{priority.label}</Badge>
                      <Badge tone={stage.tone}>{stage.label}</Badge>
                      <Badge tone={payment.tone}>{payment.label}</Badge>
                    </span>
                    <span className={`priority-due ${overdue ? 'overdue' : ''}`}>
                      <CalendarClock size={15} aria-hidden="true" />
                      <span>{formatDueDate(order.dueDate)}</span>
                    </span>
                    <span className="priority-total">{formatMoney(totals.total, order.currency || workingCurrency)}</span>
                    <ArrowRight size={17} className="priority-arrow" aria-hidden="true" />
                  </button>
                );
              })}
              {activeOrders.length > 6 ? (
                <button type="button" className="show-more-row" onClick={() => onNavigate('/pedidos/lista')}>
                  Ver los {activeOrders.length - 6} pedidos restantes <ArrowRight size={15} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          )}
        </section>

        <aside className="dashboard-side">
          <section className="card stage-card">
            <header className="card-head card-head-compact">
              <div>
                <h2>Estado del taller</h2>
                <p>Cómo se reparten los pedidos.</p>
              </div>
            </header>
            <div className="stage-bars">
              {PRODUCTION_STATUSES.map((stage) => {
                const count = orders.filter((order) => order.productionStatus === stage.id).length;
                return (
                  <button
                    type="button"
                    key={stage.id}
                    className="stage-bar-row"
                    onClick={() => onNavigate(`/pedidos?etapa=${stage.id}`)}
                  >
                    <span className="stage-bar-label">
                      <span className={`stage-dot tone-${stage.tone}`} aria-hidden="true" />
                      {stage.label}
                    </span>
                    <span className="stage-bar-track" aria-hidden="true">
                      <span
                        className={`stage-bar-fill tone-bg-${stage.tone}`}
                        style={{ width: `${count ? Math.max(8, (count / maxStageCount) * 100) : 0}%` }}
                      />
                    </span>
                    <strong>{count}</strong>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="card collections-card">
            <header className="card-head card-head-compact">
              <div>
                <h2>Cobros pendientes</h2>
                <p>Lo que todavía falta por entrar.</p>
              </div>
              <span className="mini-icon mini-icon-amber" aria-hidden="true">
                <CircleDollarSign size={19} />
              </span>
            </header>
            {pendingPayments.length === 0 ? (
              <EmptyState
                compact
                icon={CheckCircle2}
                title="Todo cobrado"
                text="No tienes pagos pendientes por ahora."
              />
            ) : (
              <>
                <div className="collections-total">
                  <small>Total pendiente</small>
                  <strong>{formatMoney(receivable, workingCurrency)}</strong>
                  {brand.showVes && Number(brand.vesRate) > 0 ? (
                    <span>{formatVes(receivable * Number(brand.vesRate), brand.vesLabel)}</span>
                  ) : null}
                </div>
                <div className="collections-list">
                  {pendingPayments.slice(0, 3).map(({ order, totals }) => {
                    const payment = getPaymentStatus(order.paymentStatus);
                    return (
                      <button
                        type="button"
                        key={order.id}
                        className="collection-row"
                        onClick={() => onNavigate(`/pedidos/${order.id}`)}
                      >
                        <span>
                          <strong>{order.clientName}</strong>
                          <small>{formatOrderNumber(order.orderNumber)}</small>
                        </span>
                        <span className="collection-right">
                          <strong>{formatMoney(totals.total, order.currency || workingCurrency)}</strong>
                          <Badge tone={payment.tone}>{payment.label}</Badge>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {pendingPayments.length > 3 ? (
                  <button
                    type="button"
                    className="show-more-row"
                    onClick={() => onNavigate('/pedidos/lista?cobro=pendiente')}
                  >
                    Ver todos los cobros pendientes <ArrowRight size={15} aria-hidden="true" />
                  </button>
                ) : null}
              </>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
