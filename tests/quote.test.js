import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOrderQuote, buildQuoteMessage, formatOrderNumber } from '../src/js/quote.js';
import { DEFAULT_BRAND } from '../src/js/defaults.js';

const order = {
  orderNumber: 7,
  clientName: 'María',
  title: 'Pedido de cumpleaños',
  discountPct: 10,
};
const items = [
  { name: 'Lámpara luna', quantity: 2, summary: { unitFinalPrice: 10 }, config: { extrasNote: 'Caja de regalo' } },
  { name: 'Organizador', quantity: 1, summary: { unitFinalPrice: 15 }, config: {} },
];

test('formatOrderNumber rellena a cuatro dígitos', () => {
  assert.equal(formatOrderNumber(7), '#0007');
  assert.equal(formatOrderNumber(12345), '#12345');
  assert.equal(formatOrderNumber(null), '#----');
});

test('buildOrderQuote incluye todos los productos, descuento, total en euros y bolívares', () => {
  const text = buildOrderQuote(order, items, { ...DEFAULT_BRAND, vesRate: 50 });
  assert.match(text, /Cotización #0007/);
  assert.match(text, /Lámpara luna\* ×2/);
  assert.match(text, /Organizador\*/);
  assert.match(text, /Caja de regalo/);
  assert.match(text, /Subtotal: €35\.00/);
  assert.match(text, /Descuento \(10%\): -€3\.50/);
  assert.match(text, /Total: €31\.50/);
  assert.match(text, /Bs\. 1\.575,00/);
  assert.match(text, /Referencia a tasa 50\.00 Bs\.\/EUR/);
  assert.doesNotMatch(text, /\$/);
  assert.match(text, /3 unidades en total/);
  assert.match(text, /Instagram: @somostridy/);
  assert.match(text, /💳 \*Datos para el pago:\*/);
  assert.match(text, /Pago móvil Jatniel\n0412-4755165\n24\.648\.014\nBanesco/);
  assert.match(text, /Binance: jallares@gmail\.com/);
  const totalIndex = text.indexOf('*Total:');
  const paymentIndex = text.indexOf('Datos para el pago');
  const footerIndex = text.indexOf('Precios sujetos a cambios');
  assert.ok(totalIndex < paymentIndex && paymentIndex < footerIndex, 'El pago debe ir después del total y antes de la nota');
});

test('buildQuoteMessage omite el bloque de pago si no hay datos configurados', () => {
  const text = buildOrderQuote(order, items, { ...DEFAULT_BRAND, paymentDetails: '   ' });
  assert.doesNotMatch(text, /Datos para el pago|Pago móvil|Binance/);
});

test('buildOrderQuote no expone costos internos ni ganancias', () => {
  const text = buildOrderQuote(order, items, DEFAULT_BRAND);
  assert.doesNotMatch(text, /Costo base|Ganancia|margen|markup|mano de obra/i);
});

test('buildOrderQuote funciona sin descuento y con un solo producto', () => {
  const text = buildOrderQuote({ orderNumber: 8, clientName: 'Luis', discountPct: 0 }, [items[1]], DEFAULT_BRAND);
  assert.doesNotMatch(text, /Subtotal:/);
  assert.match(text, /Total: €15\.00/);
  assert.match(text, /1 unidad en total/);
});

test('buildQuoteMessage omite el número cuando la cotización aún no se ha guardado', () => {
  const text = buildOrderQuote({ clientName: 'María', discountPct: 0 }, [items[1]], DEFAULT_BRAND);
  assert.match(text, /\*Cotización\*/);
  assert.doesNotMatch(text, /#----/);
});

test('buildQuoteMessage acepta quoteNumber', () => {
  const text = buildOrderQuote({ quoteNumber: 15, clientName: 'Ana' }, [items[1]], DEFAULT_BRAND);
  assert.match(text, /Cotización #0015/);
});

test('buildQuoteMessage usa la moneda y la tasa efectiva del pedido', () => {
  const text = buildQuoteMessage(
    { ...order, orderNumber: 9, currency: 'USD' },
    items,
    { ...DEFAULT_BRAND, workingCurrency: 'EUR', showVes: true },
    { rate: 950, source: 'usd_binance', locked: true }
  );
  assert.match(text, /Total: \$31\.50/);
  assert.match(text, /Bs\. 29\.925,00/);
  assert.match(text, /Referencia a tasa 950\.00 Bs\.\/USD/);
  assert.doesNotMatch(text, /€/);
});
