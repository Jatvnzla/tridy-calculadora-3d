// Shared serverless fetcher for Venezuela EUR/VES exchange rates:
// - Euro oficial BCV + Euro paralelo (referencia) via DolarApi (ve.dolarapi.com/v1/euros)
// Pure Web APIs so it runs unchanged on Vercel Functions, Cloudflare Pages Functions, and Vite middleware.

const EURO_API_URL = 'https://ve.dolarapi.com/v1/euros';

const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

function round2(n) {
  return Math.round(n * 100) / 100;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 7000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchEuroRates() {
  const res = await fetchWithTimeout(EURO_API_URL, {
    headers: {
      Accept: 'application/json',
      'User-Agent': USER_AGENT,
    },
  });
  if (!res.ok) throw new Error(`DolarApi (euros) HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Respuesta inválida de DolarApi');

  const euros = data.filter((d) => !d?.moneda || String(d.moneda).toUpperCase() === 'EUR');
  const oficial = euros.find((d) => String(d?.fuente || '').toLowerCase() === 'oficial');
  const paralelo = euros.find((d) => String(d?.fuente || '').toLowerCase() === 'paralelo');

  const bcvRate = Number(oficial?.promedio);
  const paraleloRate = Number(paralelo?.promedio);

  return {
    bcv:
      Number.isFinite(bcvRate) && bcvRate > 0
        ? {
            rate: round2(bcvRate),
            updatedAt: oficial?.fechaActualizacion || new Date().toISOString(),
            source: 'BCV Euro · DolarApi',
          }
        : null,
    paralelo:
      Number.isFinite(paraleloRate) && paraleloRate > 0
        ? {
            rate: round2(paraleloRate),
            updatedAt: paralelo?.fechaActualizacion || new Date().toISOString(),
            source: 'Euro paralelo · DolarApi',
          }
        : null,
  };
}

export async function fetchExchangeRates() {
  let result = null;
  try {
    result = await fetchEuroRates();
  } catch {
    result = null;
  }

  const bcv = result?.bcv || null;
  const paralelo = result?.paralelo || null;
  const warnings = [];
  if (!bcv) warnings.push('No se pudo actualizar la tasa oficial BCV del euro.');
  if (!paralelo) warnings.push('No se pudo actualizar la referencia del euro paralelo.');

  const ok = Boolean(bcv || paralelo);
  return {
    ok,
    fetchedAt: new Date().toISOString(),
    bcv,
    paralelo,
    warnings: ok ? warnings : [],
    message: ok ? '' : 'No se pudieron consultar las tasas del euro en este momento.',
  };
}
