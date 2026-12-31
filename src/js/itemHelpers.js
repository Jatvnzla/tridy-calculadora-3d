import { calculateCost } from './calculator.js';

export function uid(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function findMatchingSpool(type = '', filaments = []) {
  const norm = (s = '') => s.toUpperCase().replace(/MATTE/g, 'MATE').replace(/\s+/g, ' ').trim();
  const t = norm(type);
  if (!filaments.length) return null;
  if (!t) return filaments[0];
  return (
    filaments.find((f) => norm(f.name) === t) ||
    (t.includes('PETG') && t.includes('CF') && filaments.find((f) => norm(f.type) === 'PETG-CF')) ||
    (t.includes('PETG') && t.includes('MATE') && filaments.find((f) => norm(f.type) === 'PETG' && norm(f.name).includes('MATE'))) ||
    (t.includes('PETG') && filaments.find((f) => norm(f.type) === 'PETG')) ||
    (t.includes('MATE') && filaments.find((f) => norm(f.name).includes('MATE'))) ||
    (t.includes('SILK') && filaments.find((f) => norm(f.name).includes('SILK'))) ||
    (t.includes('CF') && filaments.find((f) => norm(f.type).includes('CF') || norm(f.name).includes('CF'))) ||
    (t.includes('PLA+') && filaments.find((f) => norm(f.type) === 'PLA+' || norm(f.name).includes('PLA+'))) ||
    filaments.find((f) => norm(f.type) === t) ||
    filaments.find((f) => t.includes(norm(f.type))) ||
    filaments[0]
  );
}

export function createDefaultItemConfig({ brand = {}, printers = [], filaments = [] } = {}) {
  const spool = filaments[0] || null;
  return {
    modelName: '',
    sourceUrl: '',
    sourceType: '',
    license: '',
    coverUrl: '',
    notes: '',
    quantity: 1,
    hours: 0,
    minutes: 0,
    platesCount: 1,
    printerId: printers[0]?.id || 'bambu-a1',
    filaments: [
      {
        id: uid('fl'),
        filamentId: spool?.id || '',
        label: spool?.name || 'PLA Básico',
        color: spool?.color || '#10B981',
        grams: 0,
        pricePerKg: spool?.pricePerKg ?? 20,
      },
    ],
    purgeGrams: Number(brand.defaultPurgeGrams) || 0,
    electricityRate: Number(brand.defaultElectricityRate ?? 0.12),
    prepMinutes: Number(brand.defaultPrepMinutes ?? 15),
    laborRate: Number(brand.defaultLaborRate ?? 5),
    flatPostProcess: 0,
    extrasCost: 0,
    extrasNote: '',
    packageOptionIds: [],
    postProcessOptionIds: [],
    legacyExtrasCost: 0,
    failurePct: Number(brand.defaultFailurePct ?? 8),
    pricingMode: brand.defaultPricingMode === 'margin' ? 'margin' : 'markup',
    profitPct: Number(brand.defaultMarkupPct ?? 60),
    rounding: brand.defaultRounding || '0.5',
    minPrice: Number(brand.defaultMinPrice ?? 2),
    discountPct: 0,
  };
}

/**
 * Vuelca un perfil extraído (enlace, .3mf o texto) dentro de la configuración
 * de un producto, respetando las líneas existentes si el perfil no trae datos.
 */
export function applyProfileToConfig(config, profile, meta = {}, filaments = []) {
  const next = { ...config, filaments: [...(config.filaments || [])] };
  if (!profile) return next;
  const totalSec = Number(profile.seconds || 0);
  if (totalSec > 0) {
    next.hours = Math.floor(totalSec / 3600);
    next.minutes = Math.round((totalSec % 3600) / 60);
    if (next.minutes === 60) {
      next.hours += 1;
      next.minutes = 0;
    }
  }
  if (meta.title) next.modelName = meta.title;
  if (meta.url !== undefined) next.sourceUrl = meta.url;
  if (meta.source) next.sourceType = meta.source;
  if (meta.license !== undefined) next.license = meta.license;
  if (meta.coverUrl) next.coverUrl = meta.coverUrl;
  next.platesCount = Math.max(1, Number(profile.plates?.length || meta.platesCount || 1));

  if (Array.isArray(profile.filaments) && profile.filaments.length > 0) {
    next.filaments = profile.filaments.map((f) => {
      const spool = findMatchingSpool(f.type, filaments);
      const type = String(f.type || '').toUpperCase();
      return {
        id: uid('fl'),
        filamentId: spool?.id || '',
        label: type && spool && type === String(spool.type || '').toUpperCase() ? spool.name : f.type || spool?.name || 'PLA',
        color: f.color || spool?.color || '#10B981',
        grams: Math.max(0, Number(f.usedG || 0)),
        pricePerKg: spool?.pricePerKg ?? 20,
      };
    });
  } else if (Number(profile.grams || 0) > 0) {
    const spool = filaments[0] || null;
    next.filaments = [
      {
        id: uid('fl'),
        filamentId: spool?.id || '',
        label: spool?.name || 'PLA',
        color: spool?.color || '#10B981',
        grams: Number(profile.grams),
        pricePerKg: spool?.pricePerKg ?? 20,
      },
    ];
  }
  return next;
}

/**
 * Calcula el producto y devuelve la "foto" que se guarda en el pedido.
 * Los precios y costos guardados no cambian si luego se edita el catálogo.
 */
export function computeItemSummary(config, quantity, printers = [], brand = {}) {
  const qty = Math.max(1, Math.round(Number(quantity) || 1));
  const calc = calculateCost({ ...config, quantity: qty, discountPct: 0 }, printers, brand);
  return {
    quantity: calc.qty,
    totalHours: calc.totalHours,
    totalGrams: calc.totalGrams,
    mainGrams: calc.mainGrams,
    purgeGrams: calc.purgeGrams,
    materialCost: calc.materialCost,
    machineCost: calc.machineCost,
    laborCost: calc.laborCost,
    extrasCost: calc.extrasCost,
    riskCost: calc.riskCost,
    failurePct: calc.failurePct,
    unitBaseCost: calc.unitBaseCost,
    baseCostTotal: calc.totalBaseCost,
    unitFinalPrice: calc.unitFinalPrice,
    totalPrice: calc.totalFinalPrice,
    unitProfit: calc.unitProfit,
    totalProfit: calc.totalProfit,
    effectiveMarginPct: calc.effectiveMarginPct,
    effectiveMarkupPct: calc.effectiveMarkupPct,
    printerName: calc.printer?.name || 'Estándar',
    pricingMode: config.pricingMode === 'margin' ? 'margin' : 'markup',
    profitPct: Math.max(0, Number(config.profitPct) || 0),
    filamentLines: calc.filamentLines.map((line) => ({
      label: line.label || '',
      color: line.color || '#10B981',
      grams: line.grams,
      pricePerKg: line.pricePerKg,
      cost: line.cost,
    })),
  };
}

export function buildItemRecord({ id, name, quantity, config, printers, brand, priceOverride = null }) {
  const qty = Math.max(1, Math.round(Number(quantity) || 1));
  const cleanConfig = { ...config, quantity: qty, discountPct: 0 };
  const summary = computeItemSummary(cleanConfig, qty, printers, brand);
  let override = null;
  if (priceOverride !== null && priceOverride !== undefined && priceOverride !== '') {
    const n = Number(priceOverride);
    if (Number.isFinite(n) && n >= 0) {
      override = Math.round(n * 100) / 100;
      summary.unitFinalPrice = override;
      summary.totalPrice = override * qty;
      summary.unitProfit = override - summary.unitBaseCost;
      summary.totalProfit = summary.unitProfit * qty;
      summary.effectiveMarginPct = override > 0 ? (summary.unitProfit / override) * 100 : 0;
      summary.effectiveMarkupPct = summary.unitBaseCost > 0 ? (summary.unitProfit / summary.unitBaseCost) * 100 : 0;
    }
  }
  return {
    id: id || crypto.randomUUID(),
    name: (name || '').trim() || 'Producto sin nombre',
    quantity: qty,
    config: cleanConfig,
    summary,
    priceOverride: override,
  };
}
