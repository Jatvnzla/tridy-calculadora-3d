// Venezuela exchange rates for the currencies supported by TRiDY:
// - eur_bcv: Euro oficial BCV via DolarApi (/v1/euros)
// - usd_bcv: Dólar oficial BCV via DolarApi (/v1/dolares)
// - usd_binance: mediana USDT/VES en Binance P2P (referencia dólar paralelo)
// Pure Web APIs so it runs unchanged on Vercel Functions, Cloudflare Pages Functions and Vite middleware.

const DOLAR_API_EUROS = 'https://ve.dolarapi.com/v1/euros';
const DOLAR_API_DOLARES = 'https://ve.dolarapi.com/v1/dolares';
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

async function fetchOfficial(moneda, url, sourceLabel) {
  const res = await fetchWithTimeout(url, {
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
  });
  if (!res.ok) throw new Error(`DolarApi ${moneda} HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Respuesta inválida de DolarApi');
  const rows = data.filter((d) => !d?.moneda || String(d.moneda).toUpperCase() === moneda);
  const oficial = rows.find((d) => String(d?.fuente || '').toLowerCase() === 'oficial');
  const rate = Number(oficial?.promedio);
  if (!Number.isFinite(rate) || rate <= 0) return null;
  return {
    rate: round2(rate),
    updatedAt: oficial?.fechaActualizacion || new Date().toISOString(),
    source: sourceLabel,
  };
}

async function fetchBinanceSide(tradeType) {
  const res = await fetchWithTimeout(BINANCE_P2P_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': USER_AGENT },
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
  return median(prices);
}

async function fetchBinanceP2P() {
  const [buyRes, sellRes] = await Promise.allSettled([fetchBinanceSide('BUY'), fetchBinanceSide('SELL')]);
  const buy = buyRes.status === 'fulfilled' ? buyRes.value : null;
  const sell = sellRes.status === 'fulfilled' ? sellRes.value : null;
  if (buy === null && sell === null) return null;
  const rate = buy !== null && sell !== null ? round2((buy + sell) / 2) : buy !== null ? buy : sell;
  return {
    rate,
    buy: buy !== null ? round2(buy) : null,
    sell: sell !== null ? round2(sell) : null,
    updatedAt: new Date().toISOString(),
    source: 'Binance P2P (USDT/VES)',
  };
}

export async function fetchExchangeRates() {
  const [eurRes, usdRes, binanceRes] = await Promise.allSettled([
    fetchOfficial('EUR', DOLAR_API_EUROS, 'BCV Euro · DolarApi'),
    fetchOfficial('USD', DOLAR_API_DOLARES, 'BCV Dólar · DolarApi'),
    fetchBinanceP2P(),
  ]);

  const eur_bcv = eurRes.status === 'fulfilled' ? eurRes.value : null;
  const usd_bcv = usdRes.status === 'fulfilled' ? usdRes.value : null;
  const usd_binance = binanceRes.status === 'fulfilled' ? binanceRes.value : null;

  const warnings = [];
  if (!eur_bcv) warnings.push('No se pudo actualizar el Euro BCV.');
  if (!usd_bcv) warnings.push('No se pudo actualizar el Dólar BCV.');
  if (!usd_binance) warnings.push('No se pudo actualizar el Dólar Binance P2P.');

  const ok = Boolean(eur_bcv || usd_bcv || usd_binance);
  return {
    ok,
    fetchedAt: new Date().toISOString(),
    eur_bcv,
    usd_bcv,
    usd_binance,
    warnings: ok ? warnings : [],
    message: ok ? '' : 'No se pudieron consultar las tasas en este momento.',
  };
}
