import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchExchangeRates } from '../src/js/ratesCore.js';

test('fetchExchangeRates obtiene Euro BCV, Dólar BCV y Dólar Binance P2P', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push(String(url));
    if (String(url).endsWith('/euros')) {
      return new Response(JSON.stringify([{ moneda: 'EUR', fuente: 'oficial', promedio: 1014.4258 }]), { status: 200 });
    }
    if (String(url).endsWith('/dolares')) {
      return new Response(JSON.stringify([{ moneda: 'USD', fuente: 'oficial', promedio: 950.6469 }]), { status: 200 });
    }
    const body = JSON.parse(options.body || '{}');
    const prices = body.tradeType === 'BUY' ? [1129, 1130, 1131] : [1127, 1128, 1129];
    return new Response(JSON.stringify({ data: prices.map((p) => ({ adv: { price: String(p) } })) }), { status: 200 });
  };
  try {
    const result = await fetchExchangeRates();
    assert.equal(result.ok, true);
    assert.ok(calls.includes('https://ve.dolarapi.com/v1/euros'));
    assert.ok(calls.includes('https://ve.dolarapi.com/v1/dolares'));
    assert.equal(result.eur_bcv.rate, 1014.43);
    assert.equal(result.usd_bcv.rate, 950.65);
    assert.equal(result.usd_binance.buy, 1130);
    assert.equal(result.usd_binance.sell, 1128);
    assert.equal(result.usd_binance.rate, 1129);
    assert.deepEqual(result.warnings, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchExchangeRates devuelve ok=false si todas las fuentes fallan', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('error', { status: 503 });
  try {
    const result = await fetchExchangeRates();
    assert.equal(result.ok, false);
    assert.equal(result.eur_bcv, null);
    assert.equal(result.usd_bcv, null);
    assert.equal(result.usd_binance, null);
    assert.match(result.message, /No se pudieron consultar/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
