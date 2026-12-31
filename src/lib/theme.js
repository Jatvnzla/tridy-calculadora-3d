import { ACCENT_THEMES } from '../js/defaults.js';

export function getAccentTheme(accentId = 'tridy') {
  return ACCENT_THEMES.find((theme) => theme.id === accentId) || ACCENT_THEMES[0];
}

export function hexToRgb(hex = '#AAFF01') {
  const clean = String(hex || '').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((char) => char + char).join('') : clean;
  if (!/^[0-9a-f]{6}$/i.test(full)) return '170, 255, 1';
  return `${parseInt(full.slice(0, 2), 16)}, ${parseInt(full.slice(2, 4), 16)}, ${parseInt(full.slice(4, 6), 16)}`;
}

function lightenHex(hex = '#AAFF01', amount = 0.2) {
  const rgb = hexToRgb(hex).split(',').map((part) => Number(part.trim()));
  const light = rgb.map((channel) => Math.round(channel + (255 - channel) * amount));
  return `#${light.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

export function accentCssVars(accentId = 'tridy') {
  const theme = getAccentTheme(accentId);
  const rgb = hexToRgb(theme.hex);
  return {
    '--accent': lightenHex(theme.hex),
    '--accent-strong': theme.hex,
    '--accent-ink': theme.ink,
    '--accent-soft': `rgba(${rgb}, 0.12)`,
    '--accent-border': `rgba(${rgb}, 0.3)`,
    '--accent-rgb': rgb,
  };
}

/** Aplica el acento visual en el documento sin tocar cálculos ni datos. */
export function applyAccentTheme(accentId = 'tridy') {
  if (typeof document === 'undefined') return;
  const vars = accentCssVars(accentId);
  for (const [key, value] of Object.entries(vars)) {
    document.documentElement.style.setProperty(key, value);
  }
}
