import test from 'node:test';
import assert from 'node:assert/strict';
import { accentCssVars, getAccentTheme, hexToRgb } from '../src/lib/theme.js';

test('getAccentTheme encuentra el tema y cae al verde TRiDY si no existe', () => {
  assert.equal(getAccentTheme('amber').name, 'Ámbar Taller');
  assert.equal(getAccentTheme('no-existe').id, 'tridy');
  assert.equal(getAccentTheme().id, 'tridy');
});

test('hexToRgb convierte colores de marca a canales CSS', () => {
  assert.equal(hexToRgb('#10B981'), '16, 185, 129');
  assert.equal(hexToRgb('#0f8'), '0, 255, 136');
  assert.equal(hexToRgb('invalido'), '170, 255, 1');
});

test('accentCssVars genera variables coherentes para el tema elegido', () => {
  const amber = accentCssVars('amber');
  assert.equal(amber['--accent-strong'], '#F59E0B');
  assert.equal(amber['--accent-rgb'], '245, 158, 11');
  assert.match(amber['--accent'], /^#[0-9A-F]{6}$/);
  assert.match(amber['--accent-border'], /^rgba\(245, 158, 11, 0\.3\)$/);
  assert.notEqual(amber['--accent'], amber['--accent-strong']);
  const fallback = accentCssVars('desconocido');
  assert.equal(fallback['--accent-strong'], '#AAFF01');
});
