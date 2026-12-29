import { fetchExchangeRates } from '../../src/js/ratesCore.js';

export async function onRequestGet() {
  try {
    const result = await fetchExchangeRates();
    return new Response(JSON.stringify(result), {
      status: result.ok ? 200 : 502,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': result.ok ? 'public, max-age=300' : 'no-store',
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, message: err?.message || 'Error consultando las tasas de cambio.' }),
      {
        status: 502,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      }
    );
  }
}
