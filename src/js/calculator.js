import { getCurrencyMeta } from './currency.js';

function num(v, fallback = 0) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

function applyRounding(value, mode) {
  if (value <= 0) return 0;
  if (mode === '0.5') return Math.ceil(value * 2) / 2;
  if (mode === '1') return Math.ceil(value);
  if (mode === '5') return Math.ceil(value / 5) * 5;
  return Math.round(value * 100) / 100;
}

export function getPrinterHourlyRates(printer, electricityRate = 0.12) {
  if (!printer) {
    return { electricityPerHr: 0, depreciationPerHr: 0, maintenancePerHr: 0, totalPerHr: 0 };
  }
  const watts = Math.max(0, num(printer.watts));
  const price = Math.max(0, num(printer.price));
  const lifeHours = Math.max(100, num(printer.lifeHours, 3000));
  const maintenancePerHr = Math.max(0, num(printer.maintenancePerHour));
  const electricityPerHr = (watts / 1000) * Math.max(0, num(electricityRate));
  const depreciationPerHr = price / lifeHours;
  return {
    electricityPerHr,
    depreciationPerHr,
    maintenancePerHr,
    totalPerHr: electricityPerHr + depreciationPerHr + maintenancePerHr,
  };
}

/**
 * Un producto solo se puede costear cuando tiene tiempo de impresión y
 * material (gramos) suficientes. Evita mostrar costos/precios inventados
 * con los valores de ejemplo mientras el usuario aún no ingresa los datos.
 */
export function hasCalculationData(draft = {}) {
  const totalHours = Math.max(0, num(draft?.hours)) + Math.max(0, num(draft?.minutes)) / 60;
  const grams = (Array.isArray(draft?.filaments) ? draft.filaments : []).reduce(
    (sum, line) => sum + Math.max(0, num(line?.grams)),
    0
  );
  return totalHours > 0 && grams > 0;
}

export function calculateCost(draft, printers, brand) {
  const printerList = Array.isArray(printers) ? printers : [];
  const printer = printerList.find((p) => p.id === draft.printerId) || printerList[0];
  const hours = Math.max(0, num(draft.hours));
  const minutes = Math.max(0, num(draft.minutes));
  const totalHours = hours + minutes / 60;
  const qty = Math.max(1, Math.round(num(draft.quantity, 1)));
  const discountPct = Math.min(90, Math.max(0, num(draft.discountPct)));
  const electricityRate = Math.max(0, num(draft.electricityRate, brand?.defaultElectricityRate ?? 0.12));
  const rates = getPrinterHourlyRates(printer, electricityRate);

  // 1. Filaments + optional AMS purge/support waste
  const filamentLines = (Array.isArray(draft.filaments) ? draft.filaments : []).map((line) => {
    const grams = Math.max(0, num(line.grams));
    const pricePerKg = Math.max(0, num(line.pricePerKg));
    const cost = (grams / 1000) * pricePerKg;
    return {
      ...line,
      grams,
      pricePerKg,
      cost,
    };
  });

  const mainGrams = filamentLines.reduce((sum, l) => sum + l.grams, 0);
  const purgeGrams = Math.max(0, num(draft.purgeGrams));
  const totalGrams = mainGrams + purgeGrams;
  const prepMinutes = Math.max(0, num(draft.prepMinutes));
  const laborRate = Math.max(0, num(draft.laborRate, brand?.defaultLaborRate ?? 5));
  const flatPostProcess = Math.max(0, num(draft.flatPostProcess));
  const failurePct = Math.max(0, Math.min(80, num(draft.failurePct, brand?.defaultFailurePct ?? 8)));
  const profitPct = Math.max(0, num(draft.profitPct, brand?.defaultMarkupPct ?? 60));
  const vesRate = Math.max(0, num(brand?.vesRate, 0));

  if (!hasCalculationData(draft)) {
    return {
      printer,
      qty,
      totalHours,
      totalGrams,
      mainGrams,
      purgeGrams,
      filamentLines: filamentLines.map((line) => ({ ...line, cost: 0 })),
      rates,
      materialCost: 0,
      purgeCost: 0,
      electricityCost: 0,
      depreciationCost: 0,
      maintenanceCost: 0,
      machineCost: 0,
      laborCost: 0,
      extrasCost: 0,
      failurePct,
      riskCost: 0,
      unitBaseCost: 0,
      unitPreDiscountPrice: 0,
      unitFinalPrice: 0,
      unitProfit: 0,
      totalBaseCost: 0,
      totalFinalPrice: 0,
      totalProfit: 0,
      discountPct,
      effectiveMarginPct: 0,
      effectiveMarkupPct: 0,
      profitPerHour: 0,
      vesRate,
      unitFinalVes: 0,
      totalFinalVes: 0,
      isReady: false,
    };
  }

  const mainFilamentCost = filamentLines.reduce((sum, l) => sum + l.cost, 0);
  const avgPricePerKg = mainGrams > 0 ? (mainFilamentCost / (mainGrams / 1000)) : (filamentLines[0]?.pricePerKg || 20);
  const purgeCost = (purgeGrams / 1000) * avgPricePerKg;
  const materialCost = mainFilamentCost + purgeCost;

  // 2. Machine & electricity
  const electricityCost = rates.electricityPerHr * totalHours;
  const depreciationCost = rates.depreciationPerHr * totalHours;
  const maintenanceCost = rates.maintenancePerHr * totalHours;
  const machineCost = electricityCost + depreciationCost + maintenanceCost;

  // 3. Labor & post-processing
  const laborCost = (prepMinutes / 60) * laborRate + flatPostProcess;

  // 4. Extras & packaging
  const extrasCost = Math.max(0, num(draft.extrasCost));

  // 5. Risk / failure reserve
  const subtotalBeforeRisk = materialCost + machineCost + laborCost + extrasCost;
  const riskCost = subtotalBeforeRisk * (failurePct / 100);

  // Base cost per unit
  const unitBaseCost = subtotalBeforeRisk + riskCost;

  // 6. Pricing mode (markup vs real margin)
  const pricingMode = draft.pricingMode === 'margin' ? 'margin' : 'markup';
  let rawSaleUnit = unitBaseCost;
  if (pricingMode === 'margin') {
    const safePct = Math.min(95, profitPct);
    rawSaleUnit = unitBaseCost / (1 - safePct / 100);
  } else {
    rawSaleUnit = unitBaseCost * (1 + profitPct / 100);
  }

  const minPrice = Math.max(0, num(draft.minPrice, brand?.defaultMinPrice ?? 0));
  const preRoundUnit = Math.max(rawSaleUnit, unitBaseCost > 0 ? minPrice : 0);
  const roundedUnitPrice = applyRounding(preRoundUnit, draft.rounding || 'none');

  // Apply volume discount
  const unitFinalPrice = roundedUnitPrice * (1 - discountPct / 100);
  const totalBaseCost = unitBaseCost * qty;
  const totalFinalPrice = unitFinalPrice * qty;
  const totalProfit = totalFinalPrice - totalBaseCost;
  const unitProfit = unitFinalPrice - unitBaseCost;

  const effectiveMarginPct = totalFinalPrice > 0 ? (totalProfit / totalFinalPrice) * 100 : 0;
  const effectiveMarkupPct = totalBaseCost > 0 ? (totalProfit / totalBaseCost) * 100 : 0;
  const profitPerHour = totalHours > 0 ? unitProfit / totalHours : 0;

  const unitFinalVes = unitFinalPrice * vesRate;
  const totalFinalVes = totalFinalPrice * vesRate;

  return {
    printer,
    qty,
    totalHours,
    totalGrams,
    mainGrams,
    purgeGrams,
    filamentLines,
    rates,
    materialCost,
    purgeCost,
    electricityCost,
    depreciationCost,
    maintenanceCost,
    machineCost,
    laborCost,
    extrasCost,
    failurePct,
    riskCost,
    unitBaseCost,
    unitPreDiscountPrice: roundedUnitPrice,
    unitFinalPrice,
    unitProfit,
    totalBaseCost,
    totalFinalPrice,
    totalProfit,
    discountPct,
    effectiveMarginPct,
    effectiveMarkupPct,
    profitPerHour,
    vesRate,
    unitFinalVes,
    totalFinalVes,
    isReady: true,
  };
}

// Cotización ya guardada: respeta el precio en euros que se le dio al cliente.
// Los bolívares se calculan con la tasa de hoy.
export function calculateSavedQuote(quote, printers, brand) {
  const calc = calculateCost(quote.draft, printers, brand);
  const s = quote.summary || {};
  if (!Number.isFinite(s.totalPrice) || !Number.isFinite(s.unitPrice)) return calc;
  return {
    ...calc,
    qty: s.qty || calc.qty,
    unitFinalPrice: s.unitPrice,
    totalFinalPrice: s.totalPrice,
    unitFinalVes: s.unitPrice * calc.vesRate,
    totalFinalVes: s.totalPrice * calc.vesRate,
  };
}

export function formatMoney(amount, currency = 'EUR') {
  const n = Number.isFinite(amount) ? amount : 0;
  const sign = n < 0 ? '-' : '';
  const symbol = getCurrencyMeta(currency).symbol;
  return `${sign}${symbol}${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatVes(amount, label = 'Bs.') {
  const n = Number.isFinite(amount) ? amount : 0;
  return `${label} ${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatDuration(totalSeconds) {
  const sec = Math.max(0, Math.round(totalSeconds || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  if (m === 60) return `${h + 1} h`;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

export function buildWhatsappQuote(draft, calc, brand, internal = false) {
  const biz = (brand?.name || 'TRiDY').trim();
  const title = (draft.modelName || 'Impresión 3D personalizada').trim();
  const lines = [];

  if (internal) {
    lines.push(`*${biz} · Desglose interno*`);
    lines.push(`Modelo: ${title}`);
    if (draft.clientName) lines.push(`Cliente: ${draft.clientName}`);
    lines.push(`Cantidad: ${calc.qty} u. · Tiempo/u: ${formatDuration(calc.totalHours * 3600)}`);
    lines.push(`Filamento/u: ${calc.totalGrams.toFixed(1)} g${calc.purgeGrams > 0 ? ` (incl. ${calc.purgeGrams.toFixed(1)} g purga)` : ''}`);
    lines.push(`Impresora: ${calc.printer?.name || 'Estándar'}`);
    lines.push('');
    lines.push(`• Material: ${formatMoney(calc.materialCost)}`);
    lines.push(`• Máquina y luz: ${formatMoney(calc.machineCost)}`);
    lines.push(`• Mano de obra: ${formatMoney(calc.laborCost)}`);
    if (calc.extrasCost > 0) lines.push(`• Extras: ${formatMoney(calc.extrasCost)}`);
    lines.push(`• Riesgo (${calc.failurePct}%): ${formatMoney(calc.riskCost)}`);
    lines.push(`*Costo base/u:* ${formatMoney(calc.unitBaseCost)}`);
    lines.push(`*Precio venta total:* ${formatMoney(calc.totalFinalPrice)}${brand?.showVes && calc.vesRate > 0 ? ` (${formatVes(calc.totalFinalVes, brand.vesLabel)})` : ''}`);
    lines.push(`*Ganancia neta:* ${formatMoney(calc.totalProfit)} (margen ${calc.effectiveMarginPct.toFixed(1)}%)`);
  } else {
    lines.push(`*Cotización · ${biz}*`);
    if (brand?.tagline) lines.push(`_${brand.tagline}_`);
    lines.push('');
    if (draft.clientName) lines.push(`Hola *${draft.clientName}*, aquí tienes tu presupuesto:`);
    lines.push(`📦 *Pieza:* ${title}`);
    const materials = Array.from(new Set(calc.filamentLines.map((l) => l.label).filter(Boolean))).join(', ');
    if (materials) lines.push(`🧵 *Material:* ${materials}`);
    if (calc.qty > 1) {
      lines.push(`🔢 *Cantidad:* ${calc.qty} unidades`);
      lines.push(`• Precio unitario: *${formatMoney(calc.unitFinalPrice)}*`);
      if (calc.discountPct > 0) lines.push(`• Descuento aplicado: ${calc.discountPct}%`);
    }
    lines.push(`💰 *Total:* *${formatMoney(calc.totalFinalPrice)}*`);
    if (brand?.showVes && calc.vesRate > 0) {
      lines.push(`💵 *En ${brand.vesLabel || 'Bs.'}:* ${formatVes(calc.totalFinalVes, brand.vesLabel)} (tasa ${calc.vesRate.toFixed(2)})`);
    }
    if (draft.extrasNote) {
      lines.push(`✨ *Incluye:* ${draft.extrasNote}`);
    }
    if (brand?.quoteFooter) {
      lines.push('');
      lines.push(`_${brand.quoteFooter}_`);
    }
    if (brand?.instagram) {
      lines.push(`Instagram: ${brand.instagram}`);
    }
  }

  return lines.join('\n');
}
