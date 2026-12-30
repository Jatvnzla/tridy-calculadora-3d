import test from 'node:test';
import assert from 'node:assert/strict';
import { applyProfileToConfig, createDefaultItemConfig } from '../src/js/itemHelpers.js';
import { DEFAULT_BRAND, DEFAULT_FILAMENTS, DEFAULT_PRINTERS } from '../src/js/defaults.js';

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
