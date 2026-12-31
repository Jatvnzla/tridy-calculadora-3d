export const MAX_PORTAL_MODELS = 10;
export const MAX_MODEL_COLORS = 8;
export const MAX_PORTAL_QUANTITY = 50;
export const PORTAL_CONTACT_STORAGE_KEY = 'tridy.portal.contact.v1';

let localIdCounter = 0;

export function makePortalId(prefix = 'line') {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID()}`;
  localIdCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${localIdCounter}`;
}

export function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function normalize(value = '') {
  return String(value || '')
    .toUpperCase()
    .replace(/MATTE/g, 'MATE')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseHex(hex = '') {
  const clean = String(hex || '').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((char) => char + char).join('') : clean;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

/** Nombre aproximado del color para acompañar la muestra visual. */
export function colorName(hex = '') {
  const rgb = parseHex(hex);
  if (!rgb) return 'Color';
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const light = (max + min) / 2;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * light - 1));

  let hue = 0;
  if (delta !== 0) {
    if (max === r) hue = 60 * (((g - b) / delta) % 6);
    else if (max === g) hue = 60 * ((b - r) / delta + 2);
    else hue = 60 * ((r - g) / delta + 4);
  }
  if (hue < 0) hue += 360;

  if (light < 0.07) return 'Negro';
  if (saturation < 0.3) {
    if (light > 0.88) return 'Blanco';
    if (light > 0.78) return 'Gris claro';
    if (hue >= 195 && hue < 255 && light > 0.5) return 'Gris azulado';
    if (light > 0.35) return 'Gris';
    return 'Gris oscuro';
  }

  if (hue < 15 || hue >= 345) return 'Rojo';
  if (hue < 45) return 'Naranja';
  if (hue < 70) return 'Amarillo';
  if (hue < 105) return 'Verde lima';
  if (hue < 165) return 'Verde';
  if (hue < 195) return 'Cian';
  if (hue < 255) return 'Azul';
  if (hue < 295) return 'Violeta';
  return 'Rosa';
}

function colorDistance(a, b) {
  const first = parseHex(a);
  const second = parseHex(b);
  if (!first || !second) return Number.POSITIVE_INFINITY;
  return (first.r - second.r) ** 2 + (first.g - second.g) ** 2 + (first.b - second.b) ** 2;
}

/** Busca el material público más parecido al tipo/color que trae un perfil. */
export function matchMaterialForHint(type = '', color = '', materials = [], usedIds = []) {
  const list = Array.isArray(materials) ? materials : [];
  if (!list.length) return null;
  const wanted = normalize(type);
  let candidates = list;
  if (wanted) {
    const matching = list.filter((material) => {
      const name = normalize(material.name);
      const materialType = normalize(material.type);
      return (
        name === wanted ||
        materialType === wanted ||
        name.includes(wanted) ||
        wanted.includes(name) ||
        materialType.includes(wanted) ||
        wanted.includes(materialType)
      );
    });
    if (matching.length) candidates = matching;
  }
  const unused = candidates.filter((material) => !usedIds.includes(material.id));
  const pool = unused.length ? unused : candidates;
  if (!color) return pool[0] || null;
  return [...pool].sort((a, b) => colorDistance(color, a.color) - colorDistance(color, b.color))[0] || null;
}

export function distributeGrams(totalGrams, weights = []) {
  const count = Array.isArray(weights) ? weights.length : 0;
  if (!count) return [];
  const total = Math.max(0, Number(totalGrams) || 0);
  const sum = weights.reduce((acc, weight) => acc + Math.max(0, Number(weight) || 0), 0);
  if (total <= 0) return weights.map(() => 0);
  const effective = sum > 0 ? weights.map((weight) => Math.max(0, Number(weight) || 0)) : weights.map(() => 1);
  const effectiveSum = effective.reduce((acc, weight) => acc + weight, 0);
  const amounts = effective.map((weight) => round2((total * weight) / effectiveSum));
  const difference = round2(total - amounts.reduce((acc, amount) => acc + amount, 0));
  if (amounts.length) amounts[amounts.length - 1] = round2(amounts[amounts.length - 1] + difference);
  return amounts;
}

export function equalShares(totalGrams, count) {
  if (!count) return [];
  return distributeGrams(totalGrams, Array.from({ length: count }, () => 1));
}

/** Crea las líneas de color iniciales usando el reparto que traiga el perfil. */
export function buildInitialLines(profile, totalGrams, materials = []) {
  const materialList = Array.isArray(materials) ? materials : [];
  if (!materialList.length) return [];
  const rawLines = (Array.isArray(profile?.filaments) ? profile.filaments : [])
    .filter((line) => Number(line?.usedG) > 0)
    .slice(0, MAX_MODEL_COLORS);
  const total = Math.max(0, Number(totalGrams) || rawLines.reduce((sum, line) => sum + Number(line.usedG || 0), 0));
  if (!rawLines.length) {
    return [
      {
        id: makePortalId(),
        filamentId: materialList[0].id,
        grams: round2(total),
      },
    ];
  }
  const usedIds = [];
  const mapped = rawLines.map((line) => {
    const material = matchMaterialForHint(line.type, line.color, materialList, usedIds);
    const filamentId = material?.id || materialList[0].id;
    usedIds.push(filamentId);
    return {
      id: makePortalId(),
      filamentId,
      grams: Number(line.usedG) || 0,
    };
  });
  const amounts = distributeGrams(total, mapped.map((line) => line.grams));
  return mapped.map((line, index) => ({ ...line, grams: amounts[index] }));
}

export function rebalanceEqual(lines, totalGrams) {
  const amounts = equalShares(totalGrams, lines.length);
  return lines.map((line, index) => ({ ...line, grams: amounts[index] }));
}

export function nextUnusedMaterial(materials = [], lines = []) {
  const list = Array.isArray(materials) ? materials : [];
  if (!list.length) return '';
  const used = new Set(lines.map((line) => line.filamentId));
  return (list.find((material) => !used.has(material.id)) || list[0]).id;
}

export function addColorLine(lines, totalGrams, materials = []) {
  if (!Array.isArray(lines) || lines.length >= MAX_MODEL_COLORS) return lines;
  const filamentId = nextUnusedMaterial(materials, lines);
  if (!filamentId) return lines;
  return rebalanceEqual([...lines, { id: makePortalId(), filamentId, grams: 0 }], totalGrams);
}

export function removeColorLine(lines, totalGrams, index) {
  if (!Array.isArray(lines) || lines.length <= 1) return lines;
  return rebalanceEqual(lines.filter((_, lineIndex) => lineIndex !== index), totalGrams);
}

export function changeColorLineMaterial(lines, index, filamentId) {
  return lines.map((line, lineIndex) => (lineIndex === index ? { ...line, filamentId } : line));
}

export function materialForLine(materials = [], line) {
  return (Array.isArray(materials) ? materials : []).find((material) => material.id === line?.filamentId) || null;
}

export function materialName(material = {}) {
  const name = String(material.name || '').trim();
  const type = String(material.type || '').trim();
  if (!name) return type || 'Material';
  if (!type || name.toUpperCase() === type.toUpperCase()) return name;
  return `${name} · ${type}`;
}

export function linesGramsTotal(lines = []) {
  return round2(lines.reduce((sum, line) => sum + (Number(line?.grams) || 0), 0));
}

export function modelGramsForUnit(model) {
  return linesGramsTotal(model?.lines || []);
}

export function selectedProfile(model) {
  if (!model) return null;
  return (
    (model.profiles || []).find((profile) => Number(profile.id) === Number(model.selectedProfileId)) ||
    (model.profiles || [])[0] ||
    null
  );
}

export function validatePortalModels(models, materials, { materialsStep = false } = {}) {
  if (!Array.isArray(models) || models.length === 0) return 'Agrega al menos un modelo para continuar.';
  if (models.length > MAX_PORTAL_MODELS) return `Puedes cotizar hasta ${MAX_PORTAL_MODELS} modelos por solicitud.`;
  for (const model of models) {
    if (!selectedProfile(model)) return 'Cada modelo necesita un perfil de impresión.';
    if (!Number.isFinite(Number(model.quantity)) || Number(model.quantity) < 1) {
      return 'La cantidad de cada modelo debe ser al menos 1.';
    }
    if (materialsStep) {
      if (!materials.length) return 'No hay materiales habilitados en el portal.';
      if (!Array.isArray(model.lines) || model.lines.length === 0) {
        return 'Cada modelo necesita al menos un color o material.';
      }
      if (model.lines.length > MAX_MODEL_COLORS) {
        return `Cada modelo puede tener hasta ${MAX_MODEL_COLORS} colores.`;
      }
      if (model.lines.some((line) => !line.filamentId || !materials.some((material) => material.id === line.filamentId))) {
        return 'Elige un material disponible para cada color.';
      }
      if (linesGramsTotal(model.lines) <= 0) return 'Cada modelo necesita gramos de material mayores que cero.';
    }
  }
  return '';
}

/** Convierte el estado del asistente al payload seguro que recibe Supabase. */
export function buildPublicItems(models = []) {
  return models.map((model) => {
    const profile = selectedProfile(model);
    return {
      model_url: model.url,
      model_title: model.title || 'Modelo sin título',
      profile_name: profile?.title || '',
      cover_url: profile?.cover || model.coverUrl || '',
      seconds: Number(profile?.seconds) || 0,
      grams: modelGramsForUnit(model),
      quantity: Math.max(1, Math.round(Number(model.quantity) || 1)),
      lines: (model.lines || []).map((line) => ({
        filament_id: line.filamentId,
        grams: round2(line.grams),
      })),
    };
  });
}


export const PORTAL_COVER_STORAGE_KEY = 'tridy.portal.covers.v1';

function portalCoverStorage() {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage || null;
  } catch {
    return null;
  }
}

/** Guarda las portadas de una solicitud en el dispositivo como respaldo del seguimiento. */
export function rememberPortalCovers(token, covers) {
  if (!token) return;
  const storage = portalCoverStorage();
  if (!storage) return;
  try {
    const raw = storage.getItem(PORTAL_COVER_STORAGE_KEY);
    let cache = raw ? JSON.parse(raw) : {};
    if (!cache || typeof cache !== 'object' || Array.isArray(cache)) cache = {};
    cache[token] = { covers: Array.isArray(covers) ? covers : [], savedAt: new Date().toISOString() };
    const entries = Object.entries(cache)
      .sort(([, a], [, b]) => String(b?.savedAt || '').localeCompare(String(a?.savedAt || '')))
      .slice(0, 12);
    storage.setItem(PORTAL_COVER_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // El almacenamiento local puede estar lleno o bloqueado; no es imprescindible.
  }
}

export function recallPortalCovers(token) {
  if (!token) return [];
  const storage = portalCoverStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(PORTAL_COVER_STORAGE_KEY);
    const cache = raw ? JSON.parse(raw) : null;
    const covers = cache && typeof cache === 'object' ? cache[token]?.covers : null;
    return Array.isArray(covers) ? covers : [];
  } catch {
    return [];
  }
}

export function clearPortalCovers() {
  const storage = portalCoverStorage();
  if (!storage) return;
  try {
    storage.removeItem(PORTAL_COVER_STORAGE_KEY);
  } catch {
    // Ignorar almacenamiento no disponible.
  }
}
