import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchExchangeRates } from '../src/js/ratesCore.js';

test('fetchExchangeRates consulta el euro oficial BCV y el euro paralelo', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(
      JSON.stringify([
        {
          moneda: 'EUR',
          fuente: 'oficial',
          nombre: 'Euro',
          promedio: 1014.42580052,
          fechaActualizacion: '2026-12-30T00:00:00-04:00',
        },
        {
          moneda: 'EUR',
          fuente: 'paralelo',
          nombre: 'Paralelo',
          promedio: 1166.730926,
          fechaActualizacion: '2026-12-30T04:03:57.015Z',
        },
      ]),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  };
  try {
    const result = await fetchExchangeRates();
    assert.deepEqual(calls, ['https://ve.dolarapi.com/v1/euros']);
    assert.equal(result.ok, true);
    assert.equal(result.bcv.rate, 1014.43);
    assert.equal(result.bcv.source, 'BCV Euro · DolarApi');
    assert.equal(result.paralelo.rate, 1166.73);
    assert.equal(result.binance, undefined);
    assert.deepEqual(result.warnings, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchExchangeRates devuelve ok=false si la API del euro falla', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('error', { status: 503 });
  try {
    const result = await fetchExchangeRates();
    assert.equal(result.ok, false);
    assert.equal(result.bcv, null);
    assert.equal(result.paralelo, null);
    assert.match(result.message, /No se pudieron consultar/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
