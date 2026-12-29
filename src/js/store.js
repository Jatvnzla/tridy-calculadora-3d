import { DEFAULT_BRAND, DEFAULT_FILAMENTS, DEFAULT_PRINTERS, DEFAULT_DRAFT } from './defaults.js';

const STORAGE_KEY = 'tridy_state_v2';

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const legacyRaw = localStorage.getItem('cotas3d_state_v1');
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw);
        return {
          brand: clone(DEFAULT_BRAND),
          filaments: Array.isArray(legacy.filaments) && legacy.filaments.length ? legacy.filaments : clone(DEFAULT_FILAMENTS),
          printers: Array.isArray(legacy.printers) && legacy.printers.length ? legacy.printers : clone(DEFAULT_PRINTERS),
          quotes: Array.isArray(legacy.quotes) ? legacy.quotes : [],
          draft: { ...clone(DEFAULT_DRAFT), ...(legacy.draft || {}) },
        };
      }
      return {
        brand: clone(DEFAULT_BRAND),
        filaments: clone(DEFAULT_FILAMENTS),
        printers: clone(DEFAULT_PRINTERS),
        quotes: [],
        draft: clone(DEFAULT_DRAFT),
      };
    }
    const parsed = JSON.parse(raw);
    return {
      brand: { ...clone(DEFAULT_BRAND), ...(parsed.brand || {}) },
      filaments: Array.isArray(parsed.filaments) && parsed.filaments.length ? parsed.filaments : clone(DEFAULT_FILAMENTS),
      printers: Array.isArray(parsed.printers) && parsed.printers.length ? parsed.printers : clone(DEFAULT_PRINTERS),
      quotes: Array.isArray(parsed.quotes) ? parsed.quotes : [],
      draft: { ...clone(DEFAULT_DRAFT), ...(parsed.draft || {}) },
    };
  } catch {
    return {
      brand: clone(DEFAULT_BRAND),
      filaments: clone(DEFAULT_FILAMENTS),
      printers: clone(DEFAULT_PRINTERS),
      quotes: [],
      draft: clone(DEFAULT_DRAFT),
    };
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('No se pudo guardar en almacenamiento local:', err);
  }
}

export function exportSettingsPayload(state) {
  // Exclude large uploaded logo dataURL from URL-share payload if desired, keep in JSON file backup
  return {
    app: 'tridy',
    version: 1,
    exportedAt: new Date().toISOString(),
    brand: state.brand,
    filaments: state.filaments,
    printers: state.printers,
    quotes: state.quotes,
  };
}

export function buildSyncShareUrl(state) {
  const compact = {
    b: { ...state.brand, logoDataUrl: '' }, // keep link short for WhatsApp
    f: state.filaments,
    p: state.printers,
  };
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${window.location.origin}${window.location.pathname}#sync=${b64}`;
}

export function parseSyncFromHash() {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#sync=')) return null;
  try {
    const b64 = hash.slice(6).replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || !parsed.b) return null;
    return {
      brand: parsed.b,
      filaments: Array.isArray(parsed.f) ? parsed.f : null,
      printers: Array.isArray(parsed.p) ? parsed.p : null,
    };
  } catch {
    return null;
  }
}

export function uid(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
