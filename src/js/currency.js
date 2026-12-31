export const CURRENCY_META = {
  EUR: { code: 'EUR', symbol: '€', name: 'Euro' },
  USD: { code: 'USD', symbol: '$', name: 'Dólar' },
};

export const RATE_SOURCES = [
  { id: 'usd_bcv', label: 'Dólar BCV', currency: 'USD', hint: 'Dólar oficial BCV' },
  { id: 'usd_binance', label: 'Dólar Binance', currency: 'USD', hint: 'Binance P2P USDT/VES' },
  { id: 'eur_bcv', label: 'Euro BCV', currency: 'EUR', hint: 'Euro oficial BCV' },
];

export function getCurrencyMeta(code = 'EUR') {
  return CURRENCY_META[code] || CURRENCY_META.EUR;
}

export function currencyForSource(source = 'eur_bcv', fallback = 'EUR') {
  const found = RATE_SOURCES.find((s) => s.id === source);
  return found ? found.currency : fallback === 'USD' ? 'USD' : 'EUR';
}

export function labelForSource(source = 'eur_bcv') {
  if (source === 'manual') return 'Manual';
  return RATE_SOURCES.find((s) => s.id === source)?.label || source;
}

/**
 * Tasa efectiva Bs por unidad de moneda para una cotización/pedido.
 * 1. Si la tasa está congelada (Abonado/Pagado) se usa siempre esa.
 * 2. Si no, se usa la tasa viva de la fuente con la que se creó la cotización.
 * 3. Si la tasa viva no está disponible, se usa la última tasa de Ajustes o la inicial guardada.
 */
export function getQuoteRate(quote, brand = {}, liveRates = {}) {
  const lockedRate = Number(quote?.lockedRate);
  if (Number.isFinite(lockedRate) && lockedRate > 0) {
    return {
      rate: lockedRate,
      source: quote?.lockedRateSource || quote?.rateSource || 'eur_bcv',
      locked: true,
    };
  }
  const source = quote?.rateSource || (quote?.currency === 'USD' ? 'usd_bcv' : 'eur_bcv');
  const quoteCurrency = quote?.currency || currencyForSource(source);
  if (source === 'manual') {
    if (brand?.workingCurrency === quoteCurrency && Number(brand?.vesRate) > 0 && brand?.vesSource === 'manual') {
      return { rate: Number(brand.vesRate), source: 'manual', locked: false };
    }
    return { rate: Number(quote?.initialRate || brand?.vesRate || 0), source: 'manual', locked: false };
  }
  const live = Number(liveRates?.[source]?.rate);
  if (Number.isFinite(live) && live > 0) return { rate: live, source, locked: false };
  if (brand?.vesSource === source && brand?.workingCurrency === quoteCurrency && Number(brand?.vesRate) > 0) {
    return { rate: Number(brand.vesRate), source, locked: false };
  }
  return { rate: Number(quote?.initialRate || brand?.vesRate || 0), source, locked: false };
}

export function getBrandQuoteDefaults(brand = {}) {
  const source = brand?.vesSource || 'eur_bcv';
  const currency = brand?.workingCurrency || currencyForSource(source, 'EUR');
  const rate = Number(brand?.vesRate) || 0;
  return { currency, rateSource: source, initialRate: rate };
}

/**
 * Convierte un importe entre EUR y USD usando las tasas vivas en Bs como puente.
 * Se usa solo para totales agregados del panel/bandeja; cada cotización conserva su moneda.
 */
/**
 * Convierte el total de una cotización/pedido usando su tasa efectiva.
 * Respeta la fuente de esa cotización (BCV, Binance, manual) y su tasa
 * congelada si existe, en lugar de aplicar una tasa genérica a todos.
 */
export function convertQuoteAmount(quote, amount, targetCurrency, brand = {}, liveRates = {}) {
  const value = Number(amount) || 0;
  const fromCurrency = quote?.currency || 'EUR';
  if (!targetCurrency || fromCurrency === targetCurrency) return value;
  const sourceRate = Number(getQuoteRate(quote, brand, liveRates).rate) || 0;
  const targetRate = Number(brand?.vesRate) || 0;
  if (sourceRate > 0 && targetRate > 0) return (value * sourceRate) / targetRate;
  return convertAmount(value, fromCurrency, targetCurrency, brand, liveRates);
}

export function convertAmount(amount, fromCurrency, toCurrency, brand = {}, liveRates = {}) {
  const value = Number(amount) || 0;
  if (!fromCurrency || !toCurrency || fromCurrency === toCurrency) return value;
  const targetRate = Number(brand?.vesRate) || 0;
  const sourceRate =
    fromCurrency === 'EUR'
      ? Number(liveRates?.eur_bcv?.rate) || 0
      : Number(liveRates?.usd_bcv?.rate || liveRates?.usd_binance?.rate) || 0;
  if (targetRate > 0 && sourceRate > 0) return (value * sourceRate) / targetRate;
  return value;
}
