import { extractModelFromUrl } from '../src/js/extractCore.js';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');

  try {
    const rawUrl =
      req.method === 'POST'
        ? (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body)?.url
        : req.query?.url;

    const result = await extractModelFromUrl(rawUrl);
    return res.status(result.ok ? 200 : result.blocked ? 422 : 400).json(result);
  } catch (err) {
    return res.status(400).json({
      ok: false,
      message: err?.message || 'Error procesando el enlace.',
    });
  }
}
