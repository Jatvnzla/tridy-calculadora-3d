import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCost, formatDuration } from '../src/js/calculator.js';
import { DEFAULT_BRAND, DEFAULT_PRINTERS } from '../src/js/defaults.js';

const baseDraft = {
  modelName: 'Prueba',
  quantity: 1,
  hours: 2,
  minutes: 30,
  printerId: 'bambu-a1',
  filaments: [{ label: 'PETG', grams: 65, pricePerKg: 24 }],
  purgeGrams: 0,
  electricityRate: 0.12,
  prepMinutes: 15,
  laborRate: 5,
  flatPostProcess: 0,
  extrasCost: 0,
  failurePct: 8,
  pricingMode: 'markup',
  profitPct: 60,
  rounding: 'none',
  minPrice: 2,
  discountPct: 0,
};

test('formatDuration arrastra correctamente los minutos a horas', () => {
  assert.equal(formatDuration(3599), '1 h');
  assert.equal(formatDuration(7199), '2 h');
  assert.equal(formatDuration(3600), '1 h');
  assert.equal(formatDuration(3660), '1 h 1 min');
  assert.equal(formatDuration(9300), '2 h 35 min');
  assert.equal(formatDuration(59), '1 min');
});

test('calculateCost calcula costo, precio, margen y total del producto', () => {
  const calc = calculateCost(baseDraft, DEFAULT_PRINTERS, DEFAULT_BRAND);
  assert.equal(calc.materialCost.toFixed(2), '1.56');
  assert.equal(calc.machineCost.toFixed(2), '0.57');
  assert.equal(calc.laborCost.toFixed(2), '1.25');
  assert.equal(calc.riskCost.toFixed(2), '0.27');
  assert.equal(calc.unitBaseCost.toFixed(2), '3.65');
  assert.equal(calc.unitFinalPrice.toFixed(2), '5.83');
  assert.equal(calc.totalFinalPrice.toFixed(2), '5.83');
  assert.equal(calc.totalProfit.toFixed(2), '2.18');
  assert.equal(calc.effectiveMarginPct.toFixed(1), '37.5');
});

test('calculateCost multiplica costo y precio por la cantidad', () => {
  const one = calculateCost(baseDraft, DEFAULT_PRINTERS, DEFAULT_BRAND);
  const ten = calculateCost({ ...baseDraft, quantity: 10 }, DEFAULT_PRINTERS, DEFAULT_BRAND);
  assert.equal(ten.qty, 10);
  assert.ok(Math.abs(ten.totalBaseCost - one.unitBaseCost * 10) < 1e-9);
  assert.ok(Math.abs(ten.totalFinalPrice - one.unitFinalPrice * 10) < 1e-9);
  assert.ok(Math.abs(ten.totalProfit - one.unitProfit * 10) < 1e-9);
});

test('margen sobre venta y markup producen precios coherentes', () => {
  const margin = calculateCost({ ...baseDraft, pricingMode: 'margin', profitPct: 40 }, DEFAULT_PRINTERS, DEFAULT_BRAND);
  // El precio se redondea a centavos, por eso el margen efectivo puede variar unas centésimas.
  assert.ok(Math.abs(margin.effectiveMarginPct - 40) < 0.1);
  const markup = calculateCost({ ...baseDraft, pricingMode: 'markup', profitPct: 60 }, DEFAULT_PRINTERS, DEFAULT_BRAND);
  assert.ok(Math.abs(markup.unitFinalPrice - markup.unitBaseCost * 1.6) < 0.01);
});

test('respeta redondeo y precio mínimo', () => {
  const rounded = calculateCost({ ...baseDraft, rounding: '0.5' }, DEFAULT_PRINTERS, DEFAULT_BRAND);
  assert.equal(rounded.unitFinalPrice % 0.5, 0);
  const min = calculateCost(
    { ...baseDraft, hours: 0, minutes: 0, filaments: [], prepMinutes: 0, extrasCost: 1, profitPct: 0, minPrice: 7.25 },
    DEFAULT_PRINTERS,
    DEFAULT_BRAND
  );
  assert.equal(min.unitFinalPrice, 7.25);
});
