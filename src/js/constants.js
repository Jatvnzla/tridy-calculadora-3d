export const PRODUCTION_STATUSES = [
  { id: 'por_hacer', label: 'Por hacer', tone: 'slate', hint: 'Pendiente de planificar' },
  { id: 'en_cola', label: 'En cola', tone: 'violet', hint: 'En espera de impresión' },
  { id: 'imprimiendo', label: 'Imprimiendo', tone: 'lime', hint: 'En la impresora' },
  { id: 'post_proceso', label: 'Post-proceso', tone: 'sky', hint: 'Limpieza, lijado o acabado' },
  { id: 'listo', label: 'Listo', tone: 'green', hint: 'Listo para entregar' },
  { id: 'entregado', label: 'Entregado', tone: 'muted', hint: 'Pedido completado' },
];

export const QUOTE_STATUSES = [
  { id: 'borrador', label: 'Borrador', tone: 'slate', hint: 'Aún no se ha enviado al cliente' },
  { id: 'enviada', label: 'Enviada', tone: 'sky', hint: 'Esperando respuesta del cliente' },
  { id: 'aprobada', label: 'Aprobada', tone: 'green', hint: 'El cliente aprobó y se creó el pedido' },
  { id: 'rechazada', label: 'Rechazada', tone: 'red', hint: 'El cliente no aprobó esta cotización' },
];

export const PAYMENT_STATUSES = [
  { id: 'por_cobrar', label: 'Por cobrar', tone: 'amber' },
  { id: 'abonado', label: 'Abonado', tone: 'sky' },
  { id: 'pagado', label: 'Pagado', tone: 'green' },
];

export const PRIORITIES = [
  { id: 'urgente', label: 'Urgente', tone: 'red', rank: 0 },
  { id: 'alta', label: 'Alta', tone: 'orange', rank: 1 },
  { id: 'normal', label: 'Normal', tone: 'blue', rank: 2 },
  { id: 'baja', label: 'Baja', tone: 'muted', rank: 3 },
];

export const PRODUCTION_STATUS_IDS = PRODUCTION_STATUSES.map((s) => s.id);
export const PAYMENT_STATUS_IDS = PAYMENT_STATUSES.map((s) => s.id);
export const PRIORITY_IDS = PRIORITIES.map((p) => p.id);

const PRODUCTION_MAP = Object.fromEntries(PRODUCTION_STATUSES.map((s) => [s.id, s]));
const QUOTE_MAP = Object.fromEntries(QUOTE_STATUSES.map((s) => [s.id, s]));
const PAYMENT_MAP = Object.fromEntries(PAYMENT_STATUSES.map((s) => [s.id, s]));
const PRIORITY_MAP = Object.fromEntries(PRIORITIES.map((p) => [p.id, p]));

export function getProductionStatus(id) {
  return PRODUCTION_MAP[id] || PRODUCTION_MAP.por_hacer;
}

export function getQuoteStatus(id) {
  return QUOTE_MAP[id] || QUOTE_MAP.borrador;
}

export function getPaymentStatus(id) {
  return PAYMENT_MAP[id] || PAYMENT_MAP.por_cobrar;
}

export function getPriority(id) {
  return PRIORITY_MAP[id] || PRIORITY_MAP.normal;
}

export function getPriorityRank(id) {
  return getPriority(id).rank;
}
