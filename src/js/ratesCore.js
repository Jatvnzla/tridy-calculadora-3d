// Shared serverless fetcher for Venezuela USD/VES exchange rates:
// - BCV oficial + Paralelo fallback via DolarApi (ve.dolarapi.com)
// - Binance P2P USDT/VES median price via Binance public C2C endpoint
// Uses pure Web APIs so it runs unchanged on Vercel Functions, Cloudflare Pages Functions, and Vite middleware.

const DOLAR_API_URL = 'https://ve.dolarapi.com/v1/dolares';
const BINANCE_P2P_URL = 'https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search';

const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

function round2(n) {
  return Math.round(n * 100) / 100;
}

function median(values) {
  const sorted = values.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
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

async function fetchDolarApi() {
  const res = await fetchWithTimeout(DOLAR_API_URL, {
    headers: {
      Accept: 'application/json',
      'User-Agent': USER_AGENT,
    },
  });
  if (!res.ok) throw new Error(`DolarApi HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Respuesta inválida de DolarApi');

  const oficial = data.find((d) => String(d?.fuente || '').toLowerCase() === 'oficial');
  const paralelo = data.find((d) => String(d?.fuente || '').toLowerCase() === 'paralelo');

  const bcvRate = Number(oficial?.promedio);
  const paraleloRate = Number(paralelo?.promedio);

  return {
    bcv:
      Number.isFinite(bcvRate) && bcvRate > 0
        ? {
            rate: round2(bcvRate),
            updatedAt: oficial?.fechaActualizacion || new Date().toISOString(),
            source: 'BCV · DolarApi',
          }
        : null,
    paralelo:
      Number.isFinite(paraleloRate) && paraleloRate > 0
        ? {
            rate: round2(paraleloRate),
            updatedAt: paralelo?.fechaActualizacion || new Date().toISOString(),
            source: 'Paralelo · DolarApi',
          }
        : null,
  };
}

async function fetchBinanceSide(tradeType) {
  const res = await fetchWithTimeout(BINANCE_P2P_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': USER_AGENT,
    },
    body: JSON.stringify({
      asset: 'USDT',
      fiat: 'VES',
      merchantCheck: false,
      page: 1,
      payTypes: [],
      publisherType: null,
      rows: 10,
      tradeType,
    }),
  });
  if (!res.ok) throw new Error(`Binance P2P (${tradeType}) HTTP ${res.status}`);
  const json = await res.json();
  const prices = (Array.isArray(json?.data) ? json.data : [])
    .map((item) => parseFloat(item?.adv?.price))
    .filter((n) => Number.isFinite(n) && n > 0);
  const med = median(prices);
  return med !== null ? round2(med) : null;
}

async function fetchBinanceP2P() {
  const [buyRes, sellRes] = await Promise.allSettled([
    fetchBinanceSide('BUY'),
    fetchBinanceSide('SELL'),
  ]);
  const buy = buyRes.status === 'fulfilled' ? buyRes.value : null;
  const sell = sellRes.status === 'fulfilled' ? sellRes.value : null;
  if (buy === null && sell === null) {
    throw new Error('No se pudo obtener anuncios de Binance P2P');
  }
  const rate =
    buy !== null && sell !== null ? round2((buy + sell) / 2) : buy !== null ? buy : sell;
  return {
    rate,
    buy,
    sell,
    updatedAt: new Date().toISOString(),
    source: 'Binance P2P (USDT/VES)',
  };
}

export async function fetchExchangeRates() {
  const [dolarRes, binanceRes] = await Promise.allSettled([
    fetchDolarApi(),
    fetchBinanceP2P(),
  ]);

  const bcv = dolarRes.status === 'fulfilled' ? dolarRes.value.bcv : null;
  const paralelo = dolarRes.status === 'fulfilled' ? dolarRes.value.paralelo : null;
  const binance = binanceRes.status === 'fulfilled' ? binanceRes.value : null;

  const warnings = [];
  if (!bcv) warnings.push('No se pudo actualizar la tasa BCV.');
  if (!binance) warnings.push('No se pudo actualizar la tasa de Binance P2P.');

  const ok = Boolean(bcv || binance || paralelo);
  return {
    ok,
    fetchedAt: new Date().toISOString(),
    bcv,
    binance,
    paralelo,
    warnings,
    message: ok ? '' : 'No se pudieron consultar las tasas en este momento.',
  };
}
