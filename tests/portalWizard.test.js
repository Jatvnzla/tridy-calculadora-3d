import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addColorLine,
  buildInitialLines,
  buildPublicItems,
  changeColorLineMaterial,
  MAX_MODEL_COLORS,
  MAX_PORTAL_MODELS,
  PORTAL_COVER_STORAGE_KEY,
  clearPortalCovers,
  recallPortalCovers,
  rememberPortalCovers,
  colorName,
  distributeGrams,
  matchMaterialForHint,
  removeColorLine,
  validatePortalModels,
} from '../src/lib/portalWizard.js';

const materials = [
  { id: 'petg', name: 'PETG', type: 'PETG', color: '#AAFF01' },
  { id: 'pla-mate', name: 'PLA Mate', type: 'PLA', color: '#CBD5E1' },
  { id: 'pla-silk', name: 'PLA Silk', type: 'PLA', color: '#F59E0B' },
];

test('colorName describe colores de filamento comunes', () => {
  assert.equal(colorName('#AAFF01'), 'Verde lima');
  assert.equal(colorName('#F59E0B'), 'Naranja');
  assert.equal(colorName('#CBD5E1'), 'Gris claro');
  assert.equal(colorName('#06B6D4'), 'Cian');
  assert.equal(colorName('no-es-color'), 'Color');
});

test('matchMaterialForHint prioriza el tipo y el color más parecido del perfil', () => {
  assert.equal(matchMaterialForHint('PLA Matte', '#CBD5E1', materials).id, 'pla-mate');
  assert.equal(matchMaterialForHint('PETG', '#AAFF01', materials).id, 'petg');
  assert.equal(matchMaterialForHint('', '#F59E0B', materials).id, 'pla-silk');
});

test('distributeGrams conserva el total y reparte según los pesos', () => {
  assert.deepEqual(distributeGrams(100, [3, 1]), [75, 25]);
  const equal = distributeGrams(84.5, [1, 1, 1]);
  assert.equal(Number(equal.reduce((sum, grams) => sum + grams, 0).toFixed(2)), 84.5);
  assert.ok(equal.every((grams) => grams > 0));
});

test('buildInitialLines usa los colores del perfil y ajusta al total del modelo', () => {
  const lines = buildInitialLines(
    {
      filaments: [
        { type: 'PLA Matte', color: '#CBD5E1', usedG: 60 },
        { type: 'PLA', color: '#F59E0B', usedG: 20 },
      ],
    },
    84.5,
    materials
  );
  assert.equal(lines.length, 2);
  assert.equal(lines[0].filamentId, 'pla-mate');
  assert.equal(lines[1].filamentId, 'pla-silk');
  assert.equal(Number(lines.reduce((sum, line) => sum + line.grams, 0).toFixed(2)), 84.5);
});

test('agregar un color extra reparte los gramos entre todos los colores', () => {
  const initial = buildInitialLines({ filaments: [{ type: 'PLA', color: '#CBD5E1', usedG: 80 }] }, 80, materials);
  assert.equal(initial.length, 1);
  const withSecond = addColorLine(initial, 80, materials);
  assert.equal(withSecond.length, 2);
  assert.notEqual(withSecond[0].filamentId, withSecond[1].filamentId);
  assert.equal(Number(withSecond.reduce((sum, line) => sum + line.grams, 0).toFixed(2)), 80);
  assert.equal(withSecond[0].grams, 40);
  assert.equal(withSecond[1].grams, 40);
  const withThird = addColorLine(withSecond, 80, materials);
  assert.equal(withThird.length, 3);
  assert.equal(Number(withThird.reduce((sum, line) => sum + line.grams, 0).toFixed(2)), 80);
  const removed = removeColorLine(withThird, 80, 0);
  assert.equal(removed.length, 2);
  assert.equal(Number(removed.reduce((sum, line) => sum + line.grams, 0).toFixed(2)), 80);
});

test('cambiar el material de una línea no cambia los gramos', () => {
  const lines = [{ id: 'a', filamentId: 'petg', grams: 30 }];
  const changed = changeColorLineMaterial(lines, 0, 'pla-mate');
  assert.equal(changed[0].filamentId, 'pla-mate');
  assert.equal(changed[0].grams, 30);
});

test('el payload agrupa todos los modelos y todas sus líneas de color', () => {
  const model = {
    url: 'https://makerworld.com/en/models/123',
    title: 'Lámpara',
    selectedProfileId: 1,
    quantity: 2,
    coverUrl: 'https://images.example.com/lamp.jpg',
    profiles: [{ id: 1, title: 'PLA · 0.2mm', seconds: 9300, grams: 84.5, cover: '' }],
    lines: [
      { filamentId: 'petg', grams: 60 },
      { filamentId: 'pla-mate', grams: 24.5 },
    ],
  };
  const payload = buildPublicItems([model]);
  assert.equal(payload.length, 1);
  assert.equal(payload[0].quantity, 2);
  assert.equal(payload[0].lines.length, 2);
  assert.equal(payload[0].lines[0].filament_id, 'petg');
  assert.equal(payload[0].cover_url, 'https://images.example.com/lamp.jpg');
  assert.equal(payload[0].grams, 84.5);
  assert.equal(payload[0].profile_name, 'PLA · 0.2mm');
  assert.equal('public_margin_pct' in payload[0], false);
});

test('buildInitialLines reparte todo el total aunque el perfil traiga más de ocho colores', () => {
  const profile = {
    filaments: Array.from({ length: 9 }, (_, index) => ({
      type: 'PLA',
      color: ['#94A3B8', '#CBD5E1', '#38BDF8', '#F59E0B'][index % 4],
      usedG: 10,
    })),
  };
  const allMaterials = Array.from({ length: 9 }, (_, index) => ({
    id: `pla-${index}`,
    name: `PLA ${index + 1}`,
    type: 'PLA',
    color: '#CBD5E1',
  }));
  const lines = buildInitialLines(profile, 90, allMaterials);
  assert.equal(lines.length, 8);
  assert.equal(Number(lines.reduce((sum, line) => sum + line.grams, 0).toFixed(2)), 90);
});

test('validatePortalModels aplica los límites de modelos y colores', () => {
  const base = {
    selectedProfileId: 1,
    quantity: 1,
    profiles: [{ id: 1, title: 'Perfil', seconds: 10, grams: 10 }],
    lines: [{ filamentId: 'petg', grams: 10 }],
  };
  assert.equal(
    validatePortalModels(Array.from({ length: MAX_PORTAL_MODELS + 1 }, () => base), materials, { materialsStep: true }),
    `Puedes cotizar hasta ${MAX_PORTAL_MODELS} modelos por solicitud.`
  );
  const tooManyColors = {
    ...base,
    lines: Array.from({ length: MAX_MODEL_COLORS + 1 }, () => ({ filamentId: 'petg', grams: 1 })),
  };
  assert.equal(
    validatePortalModels([tooManyColors], materials, { materialsStep: true }),
    `Cada modelo puede tener hasta ${MAX_MODEL_COLORS} colores.`
  );
});

test('validatePortalModels bloquea modelos sin material o sin gramos', () => {
  const base = {
    selectedProfileId: 1,
    quantity: 1,
    profiles: [{ id: 1, title: 'Perfil', seconds: 10, grams: 10 }],
    lines: [{ filamentId: 'petg', grams: 10 }],
  };
  assert.equal(validatePortalModels([], materials, { materialsStep: true }), 'Agrega al menos un modelo para continuar.');
  assert.equal(validatePortalModels([{ ...base, lines: [] }], materials, { materialsStep: true }), 'Cada modelo necesita al menos un color o material.');
  assert.equal(
    validatePortalModels([{ ...base, lines: [{ filamentId: 'no-existe', grams: 10 }] }], materials, { materialsStep: true }),
    'Elige un material disponible para cada color.'
  );
  assert.equal(validatePortalModels([base], materials, { materialsStep: true }), '');
});


test('las portadas se recuerdan por token en el dispositivo y se pueden borrar', () => {
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
  };
  try {
    rememberPortalCovers('token-1', ['https://images.example.com/a.jpg', 'https://images.example.com/b.jpg']);
    assert.deepEqual(recallPortalCovers('token-1'), [
      'https://images.example.com/a.jpg',
      'https://images.example.com/b.jpg',
    ]);
    assert.deepEqual(recallPortalCovers('token-2'), []);
    assert.match(store.get(PORTAL_COVER_STORAGE_KEY), /token-1/);
    clearPortalCovers();
    assert.deepEqual(recallPortalCovers('token-1'), []);
  } finally {
    delete globalThis.window;
  }
});
