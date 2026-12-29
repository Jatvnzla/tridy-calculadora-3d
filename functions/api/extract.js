import { extractModelFromUrl } from '../../src/js/extractCore.js';

async function handle(rawUrl) {
  try {
    const result = await extractModelFromUrl(rawUrl);
    return new Response(JSON.stringify(result), {
      status: result.ok ? 200 : result.blocked ? 422 : 400,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': result.ok ? 'public, max-age=3600' : 'no-store',
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, message: err?.message || 'Error procesando el enlace.' }),
      {
        status: 400,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      }
    );
  }
}

export async function onRequestGet({ request }) {
  const { searchParams } = new URL(request.url);
  return handle(searchParams.get('url'));
}

export async function onRequestPost({ request }) {
  const body = await request.json().catch(() => ({}));
  return handle(body?.url);
}
