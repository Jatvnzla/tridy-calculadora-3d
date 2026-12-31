import test from 'node:test';
import assert from 'node:assert/strict';
import { applyProfileToConfig, buildItemRecord, createDefaultItemConfig } from '../src/js/itemHelpers.js';
import { DEFAULT_BRAND, DEFAULT_FILAMENTS, DEFAULT_PRINTERS } from '../src/js/defaults.js';
import { calculateCost } from '../src/js/calculator.js';

test('applyProfileToConfig guarda el enlace del diseño como referencia del producto', () => {
  const base = createDefaultItemConfig({
    brand: DEFAULT_BRAND,
    printers: DEFAULT_PRINTERS,
    filaments: DEFAULT_FILAMENTS,
  });
  const url = 'https://makerworld.com/en/models/123456';
  const next = applyProfileToConfig(
    base,
    {
      seconds: 9300,
      grams: 84.5,
      plates: [{ index: 1 }],
      filaments: [{ type: 'PLA Matte', color: '#E2E8F0', usedG: 84.5 }],
    },
    { title: 'Lámpara luna personalizada', url, source: 'makerworld', license: 'CC BY-NC' },
    DEFAULT_FILAMENTS
  );
  assert.equal(next.sourceUrl, url);
  assert.equal(next.modelName, 'Lámpara luna personalizada');
  assert.equal(next.sourceType, 'makerworld');
  assert.equal(next.hours, 2);
  assert.equal(next.minutes, 35);
  assert.equal(next.filaments[0].grams, 84.5);
  assert.equal(next.license, 'CC BY-NC');
});

test('createDefaultItemConfig incluye sourceUrl vacío para productos manuales', () => {
  const base = createDefaultItemConfig({
    brand: DEFAULT_BRAND,
    printers: DEFAULT_PRINTERS,
    filaments: DEFAULT_FILAMENTS,
  });
  assert.equal(base.sourceUrl, '');
  assert.deepEqual(base.packageOptionIds, []);
  assert.deepEqual(base.postProcessOptionIds, []);
  assert.equal(base.legacyExtrasCost, 0);
});

test('un producto nuevo arranca en cero y no calcula precio hasta tener tiempo y gramos', () => {
  const base = createDefaultItemConfig({
    brand: DEFAULT_BRAND,
    printers: DEFAULT_PRINTERS,
    filaments: DEFAULT_FILAMENTS,
  });
  assert.equal(base.hours, 0);
  assert.equal(base.minutes, 0);
  assert.equal(base.filaments[0].grams, 0);
  const calc = calculateCost(base, DEFAULT_PRINTERS, DEFAULT_BRAND);
  assert.equal(calc.isReady, false);
  assert.equal(calc.unitBaseCost, 0);
  assert.equal(calc.unitFinalPrice, 0);
  assert.equal(calc.totalFinalPrice, 0);

  const withGramsOnly = { ...base, filaments: [{ ...base.filaments[0], grams: 50 }] };
  assert.equal(calculateCost(withGramsOnly, DEFAULT_PRINTERS, DEFAULT_BRAND).unitFinalPrice, 0);
  const withTimeOnly = { ...base, hours: 2, minutes: 30 };
  assert.equal(calculateCost(withTimeOnly, DEFAULT_PRINTERS, DEFAULT_BRAND).unitFinalPrice, 0);
  const complete = calculateCost(withGramsOnly, DEFAULT_PRINTERS, DEFAULT_BRAND);
  assert.equal(complete.isReady, false);
  const ready = calculateCost({ ...withGramsOnly, hours: 2, minutes: 30 }, DEFAULT_PRINTERS, DEFAULT_BRAND);
  assert.equal(ready.isReady, true);
  assert.ok(ready.unitFinalPrice > 0);
});

test('buildItemRecord permite fijar un precio final manual sin cambiar el costo base', () => {
  const base = createDefaultItemConfig({
    brand: DEFAULT_BRAND,
    printers: DEFAULT_PRINTERS,
    filaments: DEFAULT_FILAMENTS,
  });
  const config = {
    ...base,
    hours: 2,
    minutes: 30,
    filaments: [{ ...base.filaments[0], grams: 80 }],
    extrasCost: 1.5,
    flatPostProcess: 2.5,
  };
  const automatic = buildItemRecord({
    id: 'item-auto',
    name: 'Prueba',
    quantity: 2,
    config,
    printers: DEFAULT_PRINTERS,
    brand: DEFAULT_BRAND,
  });
  const manual = buildItemRecord({
    id: 'item-manual',
    name: 'Prueba',
    quantity: 2,
    config,
    printers: DEFAULT_PRINTERS,
    brand: DEFAULT_BRAND,
    priceOverride: 19.95,
  });
  assert.equal(manual.priceOverride, 19.95);
  assert.equal(manual.summary.unitFinalPrice, 19.95);
  assert.equal(manual.summary.totalPrice, 39.9);
  assert.equal(manual.summary.unitBaseCost, automatic.summary.unitBaseCost);
  assert.equal(manual.summary.unitProfit, 19.95 - manual.summary.unitBaseCost);
  assert.notEqual(manual.summary.unitFinalPrice, automatic.summary.unitFinalPrice);
});

test('buildItemRecord acepta precio final manual en cero y conserva los extras', () => {
  const base = createDefaultItemConfig({
    brand: DEFAULT_BRAND,
    printers: DEFAULT_PRINTERS,
    filaments: DEFAULT_FILAMENTS,
  });
  const config = {
    ...base,
    hours: 1,
    minutes: 0,
    filaments: [{ ...base.filaments[0], grams: 40 }],
    extrasCost: 0.5,
    flatPostProcess: 1.5,
  };
  const free = buildItemRecord({
    id: 'item-free',
    name: 'Prueba',
    quantity: 1,
    config,
    printers: DEFAULT_PRINTERS,
    brand: DEFAULT_BRAND,
    priceOverride: 0,
  });
  assert.equal(free.summary.unitFinalPrice, 0);
  assert.equal(free.summary.extrasCost, 0.5);
  const withoutExtras = buildItemRecord({
    id: 'item-no-extras',
    name: 'Prueba',
    quantity: 1,
    config: { ...config, extrasCost: 0, flatPostProcess: 0 },
    printers: DEFAULT_PRINTERS,
    brand: DEFAULT_BRAND,
  });
  assert.ok(free.summary.unitBaseCost > withoutExtras.summary.unitBaseCost);
  assert.equal(free.summary.unitBaseCost, free.summary.materialCost + free.summary.machineCost + free.summary.laborCost + free.summary.extrasCost + free.summary.riskCost);
  assert.ok(free.summary.unitProfit < 0);
});
