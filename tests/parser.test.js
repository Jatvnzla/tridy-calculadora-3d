import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePastedText } from '../src/js/smartParser.js';

test('parsePastedText extrae título, tiempo, gramos, material y placas', () => {
  const parsed = parsePastedText('Soporte de auriculares\n2 h 35 min · 84.5 g · PLA Matte · 2 placas');
  assert.ok(parsed);
  assert.equal(parsed.title, 'Soporte de auriculares');
  assert.equal(parsed.seconds, 9300);
  assert.equal(parsed.grams, 84.5);
  assert.equal(parsed.platesCount, 2);
  assert.equal(parsed.filaments[0].type, 'PLA MATTE');
  assert.equal(parsed.filaments[0].usedG, 84.5);
});

test('parsePastedText devuelve null si no hay gramos ni tiempo', () => {
  assert.equal(parsePastedText(''), null);
  assert.equal(parsePastedText('Solo una descripción cualquiera sin métricas'), null);
});

test('parsePastedText reconoce formatos con minutos y gramos', () => {
  const parsed = parsePastedText('Llavero personalizado PETG\n45 min\n12 g');
  assert.ok(parsed);
  assert.equal(parsed.seconds, 2700);
  assert.equal(parsed.grams, 12);
  assert.equal(parsed.filaments[0].type, 'PETG');
});
