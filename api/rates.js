import { fetchExchangeRates } from '../src/js/ratesCore.js';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');

  try {
    const result = await fetchExchangeRates();
    return res.status(result.ok ? 200 : 502).json(result);
  } catch (err) {
    return res.status(502).json({
      ok: false,
      message: err?.message || 'Error consultando las tasas de cambio.',
    });
  }
}
