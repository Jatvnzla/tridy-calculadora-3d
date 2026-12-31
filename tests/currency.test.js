import test from 'node:test';
import assert from 'node:assert/strict';
import { convertQuoteAmount, currencyForSource, getQuoteRate, RATE_SOURCES } from '../src/js/currency.js';
import { formatMoney } from '../src/js/calculator.js';

const liveRates = {
  eur_bcv: { rate: 1014.43 },
  usd_bcv: { rate: 950.65 },
  usd_binance: { rate: 1128.69 },
};

test('fuentes de tasa soportadas: Dólar BCV, Dólar Binance y Euro BCV', () => {
  assert.deepEqual(RATE_SOURCES.map((s) => s.id), ['usd_bcv', 'usd_binance', 'eur_bcv']);
  assert.equal(currencyForSource('eur_bcv'), 'EUR');
  assert.equal(currencyForSource('usd_bcv'), 'USD');
  assert.equal(currencyForSource('usd_binance'), 'USD');
});

test('getQuoteRate usa la tasa viva de la fuente de la cotización', () => {
  assert.equal(getQuoteRate({ currency: 'EUR', rateSource: 'eur_bcv' }, {}, liveRates).rate, 1014.43);
  assert.equal(getQuoteRate({ currency: 'USD', rateSource: 'usd_bcv' }, {}, liveRates).rate, 950.65);
  assert.equal(getQuoteRate({ currency: 'USD', rateSource: 'usd_binance' }, {}, liveRates).rate, 1128.69);
});

test('getQuoteRate respeta la tasa congelada de un pedido Abonado/Pagado', () => {
  const frozen = { currency: 'EUR', rateSource: 'eur_bcv', lockedRate: 950, lockedRateSource: 'eur_bcv' };
  const result = getQuoteRate(frozen, { workingCurrency: 'EUR', vesSource: 'eur_bcv', vesRate: 1014.43 }, liveRates);
  assert.equal(result.rate, 950);
  assert.equal(result.locked, true);
  assert.equal(result.source, 'eur_bcv');
});

test('getQuoteRate usa la tasa de Ajustes o la inicial si la tasa viva no está disponible', () => {
  const quote = { currency: 'EUR', rateSource: 'eur_bcv', initialRate: 900 };
  assert.equal(getQuoteRate(quote, { workingCurrency: 'EUR', vesSource: 'eur_bcv', vesRate: 980 }, {}).rate, 980);
  assert.equal(getQuoteRate(quote, { workingCurrency: 'USD', vesSource: 'usd_bcv', vesRate: 950 }, {}).rate, 900);
});

test('formatMoney usa el símbolo de la moneda', () => {
  assert.equal(formatMoney(12.5, 'EUR'), '€12.50');
  assert.equal(formatMoney(12.5, 'USD'), '$12.50');
  assert.equal(formatMoney(-3.5, 'USD'), '-$3.50');
});

test('convertQuoteAmount usa la fuente de cada cotización para totales agregados', () => {
  const brand = { workingCurrency: 'EUR', vesSource: 'eur_bcv', vesRate: 1014.43 };
  const binanceQuote = { currency: 'USD', rateSource: 'usd_binance' };
  const result = convertQuoteAmount(binanceQuote, 100, 'EUR', brand, liveRates);
  assert.ok(Math.abs(result - (100 * 1128.69) / 1014.43) < 0.0001);
  assert.equal(convertQuoteAmount({ currency: 'EUR', rateSource: 'eur_bcv' }, 100, 'EUR', brand, liveRates), 100);
});

test('convertQuoteAmount respeta la tasa congelada al agregar', () => {
  const brand = { workingCurrency: 'EUR', vesSource: 'eur_bcv', vesRate: 1014.43 };
  const frozen = { currency: 'USD', rateSource: 'usd_binance', lockedRate: 1200 };
  const result = convertQuoteAmount(frozen, 100, 'EUR', brand, liveRates);
  assert.ok(Math.abs(result - (100 * 1200) / 1014.43) < 0.0001);
});
