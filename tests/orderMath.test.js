import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOrderTotals,
  filterOrders,
  filterQuotes,
  isOrderOverdue,
  quoteStatusCounts,
  sortOrders,
  sortQuotes,
} from '../src/js/orderMath.js';

const item = (id, quantity, unitBaseCost, unitFinalPrice) => ({
  id,
  name: `Producto ${id}`,
  quantity,
  summary: { unitBaseCost, unitFinalPrice },
});

test('computeOrderTotals suma varios productos, cantidades y descuento del pedido', () => {
  const items = [item('a', 2, 3, 5), item('b', 1, 8, 12)];
  const totals = computeOrderTotals(items, 10);
  assert.equal(totals.subtotal, 22);
  assert.equal(totals.discountAmount, 2.2);
  assert.equal(totals.total, 19.8);
  assert.equal(totals.totalCost, 14);
  assert.ok(Math.abs(totals.profit - 5.8) < 1e-9);
  assert.ok(Math.abs(totals.marginPct - (5.8 / 19.8) * 100) < 1e-9);
  assert.equal(totals.units, 3);
  assert.equal(totals.itemCount, 2);
});

test('computeOrderTotals limita el descuento entre 0 y 90', () => {
  const items = [item('a', 1, 3, 5)];
  assert.equal(computeOrderTotals(items, -10).discountPct, 0);
  assert.equal(computeOrderTotals(items, 250).discountPct, 90);
});

test('computeOrderTotals redondea descuento, total y ganancia a centavos', () => {
  const totals = computeOrderTotals([item('a', 1, 10, 20.5)], 5);
  assert.equal(totals.subtotal, 20.5);
  assert.equal(totals.discountAmount, 1.03);
  assert.equal(totals.total, 19.47);
  assert.equal(totals.totalCost, 10);
  assert.equal(totals.profit, 9.47);
  assert.equal(Math.round(totals.total * 1014.43 * 100) / 100, 19750.95);
});

test('sortOrders ordena por prioridad, luego fecha de entrega y deja entregados al final', () => {
  const orders = [
    { id: 'delivered', productionStatus: 'entregado', priority: 'urgente', dueDate: '2026-01-01', deliveredAt: '2026-01-05T10:00:00Z' },
    { id: 'low', productionStatus: 'por_hacer', priority: 'baja', dueDate: '2026-01-01' },
    { id: 'normal-late', productionStatus: 'por_hacer', priority: 'normal', dueDate: '2026-02-10' },
    { id: 'normal-soon', productionStatus: 'en_cola', priority: 'normal', dueDate: '2026-02-01' },
    { id: 'urgent', productionStatus: 'imprimiendo', priority: 'urgente', dueDate: '2026-02-20' },
    { id: 'normal-nodate', productionStatus: 'listo', priority: 'normal', dueDate: '' },
  ];
  assert.deepEqual(
    sortOrders(orders).map((o) => o.id),
    ['urgent', 'normal-soon', 'normal-late', 'normal-nodate', 'low', 'delivered']
  );
});

test('isOrderOverdue detecta vencidos solo si no están entregados', () => {
  assert.equal(isOrderOverdue({ dueDate: '2026-01-01', productionStatus: 'listo' }, '2026-01-02'), true);
  assert.equal(isOrderOverdue({ dueDate: '2026-01-01', productionStatus: 'entregado' }, '2026-01-02'), false);
  assert.equal(isOrderOverdue({ dueDate: '', productionStatus: 'listo' }, '2026-01-02'), false);
  assert.equal(isOrderOverdue({ dueDate: '2026-01-02', productionStatus: 'listo' }, '2026-01-02'), false);
});

test('filterOrders busca por cliente, producto, número y aplica filtros', () => {
  const orders = [
    { id: '1', orderNumber: 1, clientName: 'María', title: 'Regalo', notes: '', clientPhone: '', productionStatus: 'en_cola', paymentStatus: 'por_cobrar', priority: 'alta', items: [{ name: 'Lámpara luna' }] },
    { id: '2', orderNumber: 2, clientName: 'Pedro', title: 'Tienda', notes: '', clientPhone: '', productionStatus: 'listo', paymentStatus: 'pagado', priority: 'normal', items: [{ name: 'Organizador' }] },
  ];
  assert.deepEqual(filterOrders(orders, { search: 'lampara' }).map((o) => o.id), ['1']);
  assert.deepEqual(filterOrders(orders, { search: '#0002' }).map((o) => o.id), ['2']);
  assert.deepEqual(filterOrders(orders, { production: 'listo', payment: 'pagado' }).map((o) => o.id), ['2']);
  assert.deepEqual(filterOrders(orders, { priority: 'alta' }).map((o) => o.id), ['1']);
});

const quotes = [
  { id: 'q1', quoteNumber: 1, quoteStatus: 'borrador', clientName: 'María', updatedAt: '2026-01-01T10:00:00Z', items: [{ name: 'Lámpara luna' }] },
  { id: 'q2', quoteNumber: 2, quoteStatus: 'enviada', clientName: 'Carlos', updatedAt: '2026-01-02T10:00:00Z', items: [{ name: 'Organizador' }] },
  { id: 'q3', quoteNumber: 3, quoteStatus: 'aprobada', clientName: 'Andrea', updatedAt: '2026-01-03T10:00:00Z', items: [{ name: 'Prototipo' }] },
  { id: 'q4', quoteNumber: 4, quoteStatus: 'rechazada', clientName: 'Luis', updatedAt: '2026-01-04T10:00:00Z', items: [{ name: 'Soporte' }] },
  { id: 'q5', quoteNumber: 5, quoteStatus: 'enviada', clientName: 'Pedro', updatedAt: '2026-01-05T10:00:00Z', items: [{ name: 'Organizador' }] },
];

test('sortQuotes prioriza enviadas y borradores y deja aprobadas/rechazadas al final', () => {
  assert.deepEqual(
    sortQuotes(quotes).map((q) => q.id),
    ['q5', 'q2', 'q1', 'q3', 'q4']
  );
});

test('filterQuotes filtra por estado y busca sin distinguir acentos', () => {
  assert.deepEqual(filterQuotes(quotes, { status: 'enviada' }).map((q) => q.id), ['q2', 'q5']);
  assert.deepEqual(filterQuotes(quotes, { search: 'lampara' }).map((q) => q.id), ['q1']);
  assert.deepEqual(filterQuotes(quotes, { search: '#0003' }).map((q) => q.id), ['q3']);
  assert.equal(filterQuotes(quotes, { status: 'pendientes' }).length, 3);
  assert.equal(filterQuotes(quotes, { status: 'todas' }).length, 5);
});

test('quoteStatusCounts cuenta cada etapa y el total', () => {
  const counts = quoteStatusCounts(quotes);
  assert.equal(counts.borrador, 1);
  assert.equal(counts.enviada, 2);
  assert.equal(counts.aprobada, 1);
  assert.equal(counts.rechazada, 1);
  assert.equal(counts.pendientes, 3);
  assert.equal(counts.todas, 5);
});
