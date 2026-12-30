import test from 'node:test';
import assert from 'node:assert/strict';
import { applyProfileToConfig, createDefaultItemConfig } from '../src/js/itemHelpers.js';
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
