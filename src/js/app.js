import '../styles/main.css';
import defaultLogoUrl from '../assets/logo.webp?inline';
import { ACCENT_THEMES, DEFAULT_DRAFT, DEFAULT_BRAND } from './defaults.js';
import {
  loadState,
  saveState,
  exportSettingsPayload,
  buildSyncShareUrl,
  parseSyncFromHash,
  uid,
} from './store.js';
import {
  calculateCost,
  calculateSavedQuote,
  getPrinterHourlyRates,
  formatUsd,
  formatVes,
  formatDuration,
  buildWhatsappQuote,
} from './calculator.js';
import { parsePastedText, parseThreeMfFile } from './smartParser.js';
import { ICONS } from './icons.js';

// ---------- State ----------
const state = loadState();
state.draft.electricityRate = state.brand.defaultElectricityRate;
state.draft.laborRate = state.brand.defaultLaborRate;
let activeTab = 'calc'; // 'calc' | 'history' | 'catalog' | 'brand'
let importMode = 'link'; // 'link' | 'file' | 'paste'
let catalogTab = 'filaments'; // 'filaments' | 'printers'
let historyFilter = 'todas';
let historySearch = '';
let openAccordions = { extras: false, priceAdv: false };
let calcStep = 1; // 1 entrada · 2 revisión · 3 precio
let activeSheet = null; // null | 'breakdown' | 'rate' | 'filament' | 'printer'
let editingCatalogItem = null;
let extractedModel = null; // latest result from /api/extract
let importStatus = null; // { kind: 'ok'|'warn'|'err', message: string, blocked?: boolean }
let isExtracting = false;
let toastTimer = null;
let pasteBuffer = '';
let liveRates = {
  loading: false,
  fetchedAt: '',
  error: '',
  bcv: null,
  binance: null,
  paralelo: null,
  warnings: [],
};

const VES_SOURCE_LABELS = {
  manual: 'Manual',
  bcv: 'BCV',
  binance: 'P2P',
  paralelo: 'Paralelo',
};

function formatRateTime(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function getHeaderRateLabel() {
  const base = state.brand.vesLabel || 'Bs.';
  const src = state.brand.vesSource;
  if (src && src !== 'manual' && VES_SOURCE_LABELS[src]) {
    return `${base} ${VES_SOURCE_LABELS[src]}`;
  }
  return base;
}

function applySelectedVesSource(source, { silent = false } = {}) {
  const entry = liveRates[source];
  if (!entry || !Number.isFinite(Number(entry.rate)) || Number(entry.rate) <= 0) {
    if (!silent) showToast('Tasa no disponible en este momento');
    return false;
  }
  state.brand.vesRate = Number(entry.rate);
  state.brand.vesSource = source;
  state.brand.vesRateUpdatedAt = entry.updatedAt || liveRates.fetchedAt || new Date().toISOString();
  persist(true);
  render();
  if (!silent) {
    showToast(`Tasa ${VES_SOURCE_LABELS[source] || source}: ${state.brand.vesRate.toFixed(2)}`);
  }
  return true;
}

async function fetchLiveRates({ notify = false, applyActive = true } = {}) {
  if (liveRates.loading) return;
  liveRates.loading = true;
  liveRates.error = '';
  if (activeSheet === 'rate') renderSheet();
  else if (activeTab === 'brand') render();

  try {
    const res = await fetch('/api/rates');
    const data = await res.json();
    if (!data?.ok) {
      throw new Error(data?.message || 'No se pudieron consultar las tasas.');
    }
    liveRates.bcv = data.bcv || null;
    liveRates.binance = data.binance || null;
    liveRates.paralelo = data.paralelo || null;
    liveRates.fetchedAt = data.fetchedAt || new Date().toISOString();
    liveRates.warnings = Array.isArray(data.warnings) ? data.warnings : [];

    const activeSrc = state.brand.vesSource;
    if (applyActive && activeSrc && activeSrc !== 'manual' && liveRates[activeSrc]) {
      const nextRate = Number(liveRates[activeSrc].rate);
      if (Number.isFinite(nextRate) && nextRate > 0) {
        state.brand.vesRate = nextRate;
        state.brand.vesRateUpdatedAt = liveRates[activeSrc].updatedAt || liveRates.fetchedAt;
        persist(true);
      }
    }
    if (notify) {
      const parts = [];
      if (liveRates.bcv) parts.push(`BCV ${liveRates.bcv.rate.toFixed(2)}`);
      if (liveRates.binance) parts.push(`Binance ${liveRates.binance.rate.toFixed(2)}`);
      showToast(parts.length ? `Tasas actualizadas: ${parts.join(' · ')}` : 'Tasas actualizadas');
    }
  } catch (err) {
    liveRates.error = err?.message || 'Sin conexión para actualizar tasas.';
    if (notify) showToast(liveRates.error);
  } finally {
    liveRates.loading = false;
    const focusedTag = document.activeElement?.tagName;
    const isTyping = focusedTag === 'INPUT' || focusedTag === 'TEXTAREA' || focusedTag === 'SELECT';
    if (activeSheet === 'rate') renderSheet();
    else if (activeTab === 'brand' && !isTyping) render();
    else refreshLiveOutputs();
  }
}

function renderLiveRatesGrid(compact = false) {
  const src = state.brand.vesSource || 'manual';
  const card = (id, title, entry, subOverride = '') => {
    const active = src === id;
    const rateTxt = entry ? `${esc(state.brand.vesLabel || 'Bs.')} ${Number(entry.rate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : liveRates.loading ? 'Cargando...' : 'No disp.';
    const sub = subOverride || (entry?.updatedAt ? `Act. ${formatRateTime(entry.updatedAt)}` : 'Toca para aplicar');
    return `
      <button type="button" class="rate-option ${active ? 'active' : ''}" data-action="apply-rate-source" data-source="${id}" ${!entry ? 'disabled' : ''}>
        <span class="rate-option-label">${title}</span>
        <strong class="rate-option-val">${rateTxt}</strong>
        <span class="rate-option-sub">${esc(sub)}</span>
      </button>
    `;
  };
  const binanceSub = liveRates.binance
    ? [
        liveRates.binance.buy ? `C ${liveRates.binance.buy.toFixed(2)}` : '',
        liveRates.binance.sell ? `V ${liveRates.binance.sell.toFixed(2)}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  return `
    <div class="rate-options-grid ${compact ? 'compact' : ''}">
      ${card('bcv', 'BCV Oficial', liveRates.bcv)}
      ${card('binance', 'Binance P2P', liveRates.binance, binanceSub)}
    </div>
    ${
      liveRates.paralelo
        ? `<button type="button" class="rate-paralelo-pill ${src === 'paralelo' ? 'active' : ''}" data-action="apply-rate-source" data-source="paralelo">
            <span>Paralelo ref.</span>
            <strong>${esc(state.brand.vesLabel || 'Bs.')} ${Number(liveRates.paralelo.rate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
          </button>`
        : ''
    }
    ${liveRates.error ? `<p class="field-hint" style="color:var(--danger,#f87171);margin:6px 0 0;">${esc(liveRates.error)}</p>` : ''}
    ${
      liveRates.warnings?.length
        ? `<p class="field-hint" style="margin:6px 0 0;">${esc(liveRates.warnings.join(' '))}</p>`
        : ''
    }
  `;
}

const appRoot = document.getElementById('app');

// ---------- Utilities ----------
function esc(value = '') {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getTheme() {
  return ACCENT_THEMES.find((t) => t.id === state.brand.accentId) || ACCENT_THEMES[0];
}

function applyTheme() {
  const theme = getTheme();
  const root = document.documentElement.style;
  root.setProperty('--accent', theme.hex);
  root.setProperty('--accent-soft', theme.soft);
  root.setProperty('--accent-glow', theme.glow);
  root.setProperty('--accent-ink', theme.ink);
  document.title = `${state.brand.name || 'TRiDY'} · Calculadora 3D`;
  const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (appleTitle) appleTitle.setAttribute('content', state.brand.name || 'TRiDY');
}

function getLogoSrc() {
  return state.brand.logoDataUrl || defaultLogoUrl;
}

let saveTimer = null;
function persist(immediate = false) {
  if (immediate) {
    clearTimeout(saveTimer);
    saveState(state);
    return;
  }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveState(state), 180);
}

function showToast(message) {
  const prev = document.querySelector('.toast');
  if (prev) prev.remove();
  clearTimeout(toastTimer);
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `${ICONS.check}<span>${esc(message)}</span>`;
  document.body.appendChild(el);
  toastTimer = setTimeout(() => el.remove(), 2400);
}

async function copyText(text, successMsg = 'Copiado al portapapeles') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(successMsg);
  }
}

function openWhatsapp(text) {
  const phone = (state.brand.whatsapp || '').replace(/[^\d]/g, '');
  const base = phone ? `https://wa.me/${phone}` : 'https://wa.me/';
  window.open(`${base}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
}

function findMatchingSpool(type = '') {
  const norm = (s = '') => s.toUpperCase().replace(/MATTE/g, 'MATE').replace(/\s+/g, ' ').trim();
  const t = norm(type);
  if (!t) return state.filaments[0];
  return (
    state.filaments.find((f) => norm(f.name) === t) ||
    (t.includes('PETG') && t.includes('CF') && state.filaments.find((f) => norm(f.type) === 'PETG-CF')) ||
    (t.includes('PETG') && t.includes('MATE') && state.filaments.find((f) => norm(f.type) === 'PETG' && norm(f.name).includes('MATE'))) ||
    (t.includes('PETG') && state.filaments.find((f) => norm(f.type) === 'PETG')) ||
    (t.includes('MATE') && state.filaments.find((f) => norm(f.name).includes('MATE'))) ||
    (t.includes('SILK') && state.filaments.find((f) => norm(f.name).includes('SILK'))) ||
    (t.includes('CF') && state.filaments.find((f) => norm(f.type).includes('CF') || norm(f.name).includes('CF'))) ||
    (t.includes('PLA+') && state.filaments.find((f) => norm(f.type) === 'PLA+' || norm(f.name).includes('PLA+'))) ||
    state.filaments.find((f) => norm(f.type) === t) ||
    state.filaments.find((f) => t.includes(norm(f.type))) ||
    state.filaments[0]
  );
}

function applyProfileToDraft(profile, meta = {}) {
  if (!profile) return;
  const totalSec = Number(profile.seconds || 0);
  if (totalSec > 0) {
    state.draft.hours = Math.floor(totalSec / 3600);
    state.draft.minutes = Math.round((totalSec % 3600) / 60);
    if (state.draft.minutes === 60) {
      state.draft.hours += 1;
      state.draft.minutes = 0;
    }
  }
  if (meta.title) state.draft.modelName = meta.title;
  if (meta.url !== undefined) state.draft.sourceUrl = meta.url;
  if (meta.source) state.draft.sourceType = meta.source;
  if (meta.license !== undefined) state.draft.license = meta.license;
  if (meta.coverUrl) state.draft.coverUrl = meta.coverUrl;
  state.draft.platesCount = Math.max(1, Number(profile.plates?.length || meta.platesCount || 1));

  if (Array.isArray(profile.filaments) && profile.filaments.length > 0) {
    state.draft.filaments = profile.filaments.map((f) => {
      const spool = findMatchingSpool(f.type);
      return {
        id: uid('fl'),
        filamentId: spool?.id || '',
        label: f.type ? (spool && f.type.toUpperCase() === spool.type.toUpperCase() ? spool.name : f.type) : spool?.name || 'PLA',
        color: f.color || spool?.color || '#10B981',
        grams: Math.max(0, Number(f.usedG || 0)),
        pricePerKg: spool?.pricePerKg ?? 20,
      };
    });
  } else if (Number(profile.grams || 0) > 0) {
    const spool = state.filaments[0];
    state.draft.filaments = [
      {
        id: uid('fl'),
        filamentId: spool?.id || '',
        label: spool?.name || 'PLA',
        color: spool?.color || '#10B981',
        grams: Number(profile.grams),
        pricePerKg: spool?.pricePerKg ?? 20,
      },
    ];
  }
  persist();
}

function resetDraft() {
  const b = state.brand;
  state.draft = {
    ...JSON.parse(JSON.stringify(DEFAULT_DRAFT)),
    printerId: state.printers[0]?.id || 'bambu-a1',
    electricityRate: b.defaultElectricityRate,
    laborRate: b.defaultLaborRate,
    failurePct: b.defaultFailurePct,
    pricingMode: b.defaultPricingMode,
    profitPct: b.defaultMarkupPct,
    rounding: b.defaultRounding,
    minPrice: b.defaultMinPrice,
    purgeGrams: b.defaultPurgeGrams,
    prepMinutes: b.defaultPrepMinutes,
    filaments: [
      {
        id: uid('fl'),
        filamentId: state.filaments[0]?.id || '',
        label: state.filaments[0]?.name || 'PLA Básico',
        color: state.filaments[0]?.color || '#10B981',
        grams: 50,
        pricePerKg: state.filaments[0]?.pricePerKg ?? 20,
      },
    ],
  };
  extractedModel = null;
  importStatus = null;
  pasteBuffer = '';
  calcStep = 1;
  persist(true);
  render();
  showToast('Nueva cotización lista');
}

function buildSummary(draft, calc) {
  return {
    modelName: draft.modelName || 'Impresión 3D personalizada',
    clientName: draft.clientName || '',
    coverUrl: draft.coverUrl || '',
    qty: calc.qty,
    grams: calc.totalGrams,
    hours: calc.totalHours,
    totalPrice: calc.totalFinalPrice,
    totalVes: calc.totalFinalVes,
    unitPrice: calc.unitFinalPrice,
    baseCost: calc.totalBaseCost,
    profit: calc.totalProfit,
    marginPct: calc.effectiveMarginPct,
    vesRate: calc.vesRate,
  };
}

const BASE_FIELDS = {
  defaultElectricityRate: 'electricityRate',
  defaultLaborRate: 'laborRate',
  defaultFailurePct: 'failurePct',
  defaultMarkupPct: 'profitPct',
  defaultRounding: 'rounding',
  defaultMinPrice: 'minPrice',
  defaultPurgeGrams: 'purgeGrams',
  defaultPrepMinutes: 'prepMinutes',
};

// Las tarifas ya no se ven al cotizar: siempre salen de Ajustes
function syncHiddenRates() {
  state.draft.electricityRate = state.brand.defaultElectricityRate;
  state.draft.laborRate = state.brand.defaultLaborRate;
}

function saveCurrentQuote() {
  const calc = calculateCost(state.draft, state.printers, state.brand);
  const now = new Date().toISOString();
  const existingIdx = state.draft.id ? state.quotes.findIndex((q) => q.id === state.draft.id) : -1;
  const record = {
    id: existingIdx >= 0 ? state.draft.id : uid('qt'),
    status: existingIdx >= 0 ? state.quotes[existingIdx].status : 'borrador',
    createdAt: existingIdx >= 0 ? state.quotes[existingIdx].createdAt : now,
    updatedAt: now,
    draft: JSON.parse(JSON.stringify({ ...state.draft, id: existingIdx >= 0 ? state.draft.id : '' })),
    summary: buildSummary(state.draft, calc),
  };
  record.draft.id = record.id;
  state.draft.id = record.id;

  if (existingIdx >= 0) {
    state.quotes[existingIdx] = record;
    showToast('Cotización actualizada');
  } else {
    state.quotes.unshift(record);
    showToast('Guardada en Historial');
  }
  persist(true);
  if (activeSheet === 'breakdown') renderSheet();
}

function resizeImageToDataUrl(file, maxSize = 240) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/webp', 0.85));
      };
      img.onerror = () => reject(new Error('Imagen no válida'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.readAsDataURL(file);
  });
}

// ---------- Check incoming #sync= hash from spouse's phone ----------
const incomingSync = parseSyncFromHash();
if (incomingSync) {
  state.brand = { ...state.brand, ...incomingSync.brand, logoDataUrl: state.brand.logoDataUrl || '' };
  if (incomingSync.filaments?.length) state.filaments = incomingSync.filaments;
  if (incomingSync.printers?.length) state.printers = incomingSync.printers;
  state.draft.electricityRate = state.brand.defaultElectricityRate;
  state.draft.laborRate = state.brand.defaultLaborRate;
  state.draft.failurePct = state.brand.defaultFailurePct;
  state.draft.pricingMode = state.brand.defaultPricingMode;
  state.draft.profitPct = state.brand.defaultMarkupPct;
  state.draft.rounding = state.brand.defaultRounding;
  state.draft.minPrice = state.brand.defaultMinPrice;
  state.draft.purgeGrams = state.brand.defaultPurgeGrams;
  state.draft.prepMinutes = state.brand.defaultPrepMinutes;
  persist(true);
  window.history.replaceState(null, '', window.location.pathname);
  setTimeout(() => showToast(`Ajustes sincronizados: ${state.brand.name}`), 350);
}

// ---------- Rendering: Live surgical updates (keeps keyboard/focus alive) ----------
function refreshLiveOutputs() {
  const calc = calculateCost(state.draft, state.printers, state.brand);

  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  setText('live-summary-usd', formatUsd(calc.totalFinalPrice));
  const vesEl = document.getElementById('live-summary-ves');
  if (vesEl) {
    vesEl.textContent = state.brand.showVes && calc.vesRate > 0 ? formatVes(calc.totalFinalVes, state.brand.vesLabel) : '';
    vesEl.classList.toggle('hidden', !(state.brand.showVes && calc.vesRate > 0));
  }
  setText(
    'live-summary-sub',
    `Costo ${formatUsd(calc.totalBaseCost)} · Ganancia +${formatUsd(calc.totalProfit)} (${calc.effectiveMarginPct.toFixed(0)}%)`
  );

  setText('pill-filament', `${calc.totalGrams.toFixed(1)} g · ${formatUsd(calc.materialCost)}`);
  setText('pill-machine', `${formatUsd(calc.machineCost + calc.laborCost)}`);
  setText('pill-extras', `${formatUsd(calc.extrasCost + calc.riskCost)}`);
  setText('pill-pricing', `${calc.effectiveMarginPct.toFixed(0)}% margen`);
  setText(
    'printer-rate-readout',
    `${formatUsd(calc.rates.totalPerHr)}/h (luz ${formatUsd(calc.rates.electricityPerHr)} + desg. ${formatUsd(
      calc.rates.depreciationPerHr
    )} + mant. ${formatUsd(calc.rates.maintenancePerHr)})`
  );
  setText(
    'pricing-helper-readout',
    state.draft.pricingMode === 'margin'
      ? `Equivale a ${calc.effectiveMarkupPct.toFixed(0)}% sobre costo · ${formatUsd(calc.profitPerHour)}/h de ganancia`
      : `Margen real sobre venta: ${calc.effectiveMarginPct.toFixed(1)}% · ${formatUsd(calc.profitPerHour)}/h de ganancia`
  );
  setText('header-rate-val', Number(state.brand.vesRate || 0).toFixed(2));
  const rateLbl = document.getElementById('header-rate-label');
  if (rateLbl) rateLbl.textContent = getHeaderRateLabel();
}

// ---------- Templates ----------
function renderHeader() {
  return `
    <header class="app-header">
      <div class="brand-lockup">
        <img src="${esc(getLogoSrc())}" alt="Logo ${esc(state.brand.name)}" class="brand-logo" />
        <div class="brand-text">
          <h1 class="brand-name">${esc(state.brand.name || 'TRiDY')}</h1>
          <span class="brand-tagline">${esc(state.brand.tagline || 'Estudio de Impresión 3D')}</span>
        </div>
      </div>
      <div class="header-actions">
        ${
          state.brand.showVes
            ? `<button type="button" class="rate-pill" data-action="open-rate" title="Cambiar tasa del día">
                <span id="header-rate-label">${esc(getHeaderRateLabel())}</span>
                <strong id="header-rate-val">${Number(state.brand.vesRate || 0).toFixed(2)}</strong>
              </button>`
            : ''
        }
        ${
          activeTab === 'calc'
            ? `<button type="button" class="icon-btn" data-action="reset-draft" title="Nueva cotización" aria-label="Nueva cotización">
                ${ICONS.reset}
              </button>`
            : ''
        }
      </div>
    </header>
  `;
}

function renderImportCard() {
  let body = '';
  if (importMode === 'link') {
    body = `
      <form id="link-extract-form" class="import-row">
        <input
          id="input-source-url"
          class="input"
          type="url"
          inputmode="url"
          placeholder="https://makerworld.com/en/models/..."
          value="${esc(state.draft.sourceUrl)}"
          aria-label="Enlace de modelo 3D"
        />
        <button type="submit" class="btn btn-primary" ${isExtracting ? 'disabled' : ''}>
          ${isExtracting ? '<span class="spinner"></span>' : ICONS.spark}
          <span>${isExtracting ? 'Leyendo' : 'Extraer'}</span>
        </button>
      </form>
      <p class="field-hint">Compatible con MakerWorld (Bambu Lab), Printables y páginas con metadatos de modelo.</p>
    `;
  } else if (importMode === 'file') {
    body = `
      <label class="dropzone" id="file-dropzone" for="input-3mf-file">
        <div class="dropzone-icon">${ICONS.file}</div>
        <span class="dropzone-title">Subir archivo .3mf o .gcode</span>
        <span class="dropzone-sub">Lee exacto los gramos, colores, placas y tiempo de Bambu Studio / OrcaSlicer sin internet.</span>
        <input id="input-3mf-file" type="file" accept=".3mf,.gcode,.gco" class="hidden" />
      </label>
    `;
  } else {
    body = `
      <div class="field" style="margin-top:12px;">
        <textarea
          id="input-paste-text"
          class="textarea"
          placeholder="Pega el resumen copiado de Bambu Handy o MakerWorld. Ejemplo:&#10;Soporte de auriculares&#10;2 h 35 min · 84.5 g · PLA Matte · 2 placas"
        >${esc(pasteBuffer)}</textarea>
        <button type="button" class="btn btn-primary btn-sm" data-action="parse-paste">
          ${ICONS.spark}<span>Detectar gramos y tiempo</span>
        </button>
      </div>
    `;
  }

  let statusHtml = '';
  if (importStatus) {
    statusHtml = `
      <div class="import-status ${importStatus.kind}">
        ${importStatus.kind === 'ok' ? ICONS.check : ICONS.alert}
        <div>
          <div>${esc(importStatus.message)}</div>
          ${
            importStatus.blocked
              ? `<div class="import-quick-links">
                  <button type="button" class="mini-link-btn" data-import-mode="file">Abrir archivo .3mf</button>
                  <button type="button" class="mini-link-btn" data-import-mode="paste">Pegar texto</button>
                </div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  let previewHtml = '';
  if (extractedModel && extractedModel.ok) {
    const profiles = extractedModel.profiles || [];
    const showProfiles = profiles.length > 1;
    previewHtml = `
      <div class="model-preview">
        ${
          extractedModel.coverUrl
            ? `<img src="${esc(extractedModel.coverUrl)}" alt="${esc(extractedModel.title)}" class="model-thumb" loading="lazy" />`
            : `<div class="model-thumb" style="display:flex;align-items:center;justify-content:center;color:var(--accent);">${ICONS.printer}</div>`
        }
        <div class="model-info">
          <p class="model-title">${esc(extractedModel.title)}</p>
          <div class="model-badges">
            <span class="badge accent">${esc(extractedModel.source)}</span>
            ${extractedModel.license ? `<span class="badge ${/standard/i.test(extractedModel.license) ? 'warn' : ''}">${esc(extractedModel.license.slice(0, 24))}</span>` : ''}
            ${extractedModel.needAms ? `<span class="badge">AMS</span>` : ''}
          </div>
        </div>
      </div>
      ${
        showProfiles
          ? `<div class="field profile-picker">
              <label class="field-label" for="select-model-profile">Perfil de impresión (${profiles.length})</label>
              <select id="select-model-profile" class="select">
                ${profiles
                  .map(
                    (p) =>
                      `<option value="${p.id}" ${Number(extractedModel.selectedProfileId) === Number(p.id) ? 'selected' : ''}>
                        ${esc(p.title)} · ${p.grams.toFixed(1)} g · ${formatDuration(p.seconds)}
                      </option>`
                  )
                  .join('')}
              </select>
            </div>`
          : ''
      }
    `;
  }

  return `
    <section class="card">
      <div class="card-header">
        <div class="card-title-group">
          <span class="card-icon">${ICONS.link}</span>
          <div>
            <h2 class="card-title">Importar modelo</h2>
            <span class="card-sub">Enlace Bambu Lab, archivo .3mf o pegado rápido</span>
          </div>
        </div>
      </div>
      <div class="segmented" role="tablist" aria-label="Método de importación">
        <button type="button" class="seg-btn ${importMode === 'link' ? 'active' : ''}" data-import-mode="link">
          ${ICONS.link}<span>Enlace</span>
        </button>
        <button type="button" class="seg-btn ${importMode === 'file' ? 'active' : ''}" data-import-mode="file">
          ${ICONS.file}<span>.3mf</span>
        </button>
        <button type="button" class="seg-btn ${importMode === 'paste' ? 'active' : ''}" data-import-mode="paste">
          ${ICONS.clipboard}<span>Pegar</span>
        </button>
      </div>
      ${body}
      ${statusHtml}
      ${previewHtml}
    </section>
  `;
}

function renderCalculatorTab() {
  const calc = calculateCost(state.draft, state.printers, state.brand);
  const d = state.draft;
  const presets = [
    { label: 'Costo', pct: 0 },
    { label: '30%', pct: 30 },
    { label: '60%', pct: 60 },
    { label: '100%', pct: 100 },
    { label: '×3', pct: d.pricingMode === 'margin' ? 67 : 200 },
  ];

  return `
    <nav class="stepper" aria-label="Pasos de la cotización">
  ${['Entrada', 'Revisión', 'Precio'].map((label, i) => `<button type="button" class="step ${calcStep === i + 1 ? 'active' : ''}" data-step="${i + 1}" ${calcStep === i + 1 ? 'aria-current="step"' : ''}>${i + 1}. ${label}</button>`).join('')}
</nav>
    ${calcStep === 1 ? `
      ${renderImportCard()}
      <button type="button" class="btn btn-ghost btn-full" data-step="2">Llenar a mano</button>
    ` : ''}
    ${calcStep === 2 ? `
      <!-- Pieza y Cantidad -->
    <section class="card">
      <div class="card-header">
        <div class="card-title-group">
          <span class="card-icon">${ICONS.edit}</span>
          <div>
            <h2 class="card-title">Pieza y cliente</h2>
            <span class="card-sub">Datos que salen en tu cotización</span>
          </div>
        </div>
        ${d.coverUrl ? `<img src="${esc(d.coverUrl)}" alt="" style="width:32px;height:32px;border-radius:8px;object-fit:cover;border:1px solid var(--border-strong);" />` : ''}
      </div>
      <div class="field-grid">
        <div class="field full">
          <label class="field-label" for="draft-modelName">Nombre de la pieza</label>
          <input id="draft-modelName" class="input" type="text" placeholder="Ej. Lámpara luna, Organizador desk..." value="${esc(d.modelName)}" data-field="modelName" />
        </div>
        <div class="field full">
          <label class="field-label" for="draft-clientName">Cliente (opcional)</label>
          <input id="draft-clientName" class="input" type="text" placeholder="Nombre del cliente" value="${esc(d.clientName)}" data-field="clientName" />
        </div>
        <div class="field">
          <label class="field-label" for="draft-quantity">Cantidad</label>
          <div class="input-wrap">
            <input id="draft-quantity" class="input num" type="number" min="1" step="1" value="${esc(d.quantity)}" data-field="quantity" data-num="true" />
            <span class="input-adorn right">u.</span>
          </div>
        </div>
        
      </div>
    </section>

    <!-- Filamento y Tiempo -->
    <section class="card">
      <div class="card-header">
        <div class="card-title-group">
          <span class="card-icon">${ICONS.spool}</span>
          <div>
            <h2 class="card-title">Filamento y tiempo</h2>
            <span class="card-sub">Soporta multicolor / AMS</span>
          </div>
        </div>
        <span class="card-meta-pill" id="pill-filament">${calc.totalGrams.toFixed(1)} g · ${formatUsd(calc.materialCost)}</span>
      </div>

      <div class="filament-header-labels">
        <span>Material</span>
        <span>Gramos</span>
        <span>$/kg</span>
        <span></span>
      </div>
      <div class="filament-list">
        ${d.filaments
          .map(
            (line, idx) => `
          <div class="filament-row" data-line-index="${idx}">
            <div class="fil-select-wrap">
              <span class="color-dot" style="background:${esc(line.color || '#10B981')};"></span>
              <select class="select" data-line-action="spool" data-idx="${idx}" aria-label="Material de la línea ${idx + 1}">
                ${state.filaments
                  .map(
                    (sp) =>
                      `<option value="${esc(sp.id)}" ${line.filamentId === sp.id ? 'selected' : ''}>${esc(sp.name)}</option>`
                  )
                  .join('')}
                ${!state.filaments.some((sp) => sp.id === line.filamentId) ? `<option value="" selected>${esc(line.label)}</option>` : ''}
              </select>
            </div>
            <div class="input-wrap">
              <input class="input num" type="number" min="0" step="0.1" value="${esc(line.grams)}" data-line-action="grams" data-idx="${idx}" aria-label="Gramos" />
              <span class="input-adorn right">g</span>
            </div>
            <div class="input-wrap">
              <input class="input num" type="number" min="0" step="0.5" value="${esc(line.pricePerKg)}" data-line-action="pricePerKg" data-idx="${idx}" aria-label="Precio por kg" />
              <span class="input-adorn right">$</span>
            </div>
            <button type="button" class="icon-btn danger" style="width:30px;height:30px;" data-action="remove-filament-line" data-idx="${idx}" ${d.filaments.length === 1 ? 'disabled style="width:30px;height:30px;opacity:0.35;"' : ''} aria-label="Quitar filamento">
              ${ICONS.trash}
            </button>
          </div>
        `
          )
          .join('')}
      </div>

      <button type="button" class="btn btn-ghost btn-sm btn-full" style="margin-top:9px;" data-action="add-filament-line">
        ${ICONS.plus}<span>Añadir otro color / material (AMS)</span>
      </button>

      <div class="divider"></div>

      <div class="field-grid-3">
        <div class="field">
          <label class="field-label" for="draft-hours">Horas</label>
          <div class="input-wrap">
            <input id="draft-hours" class="input num" type="number" min="0" step="1" value="${esc(d.hours)}" data-field="hours" data-num="true" />
            <span class="input-adorn right">h</span>
          </div>
        </div>
        <div class="field">
          <label class="field-label" for="draft-minutes">Minutos</label>
          <div class="input-wrap">
            <input id="draft-minutes" class="input num" type="number" min="0" max="59" step="1" value="${esc(d.minutes)}" data-field="minutes" data-num="true" />
            <span class="input-adorn right">m</span>
          </div>
        </div>
        
      </div>
    </section>

    <section class="card"><div class="field-grid"><div class="field full">
            <label class="field-label" for="draft-printerId">Perfil de impresora</label>
            <select id="draft-printerId" class="select" data-field="printerId">
              ${state.printers
                .map((p) => {
                  const r = getPrinterHourlyRates(p, d.electricityRate);
                  return `<option value="${esc(p.id)}" ${d.printerId === p.id ? 'selected' : ''}>${esc(p.name)} · ${formatUsd(r.totalPerHr)}/h</option>`;
                })
                .join('')}
            </select>
            <span class="field-hint" id="printer-rate-readout">
              ${formatUsd(calc.rates.totalPerHr)}/h (luz ${formatUsd(calc.rates.electricityPerHr)} + desg. ${formatUsd(calc.rates.depreciationPerHr)} + mant. ${formatUsd(calc.rates.maintenancePerHr)})
            </span>
          </div></div></section>
      <!-- Extras y Riesgo (Accordion) -->
    <section class="card accordion-card ${openAccordions.extras ? 'open' : ''}">
      <button type="button" class="accordion-trigger" data-toggle="extras">
        <div class="card-title-group">
          <span class="card-icon">${ICONS.scale}</span>
          <div>
            <h2 class="card-title">Ajustes avanzados</h2>
            <span class="card-sub">Purga, preparación, extras y fallos</span>
          </div>
        </div>
        <div class="accordion-right">
          <span class="accordion-chevron">${ICONS.chevronDown}</span>
        </div>
      </button>
      <div class="accordion-body">
        <div class="field-grid"><div class="field">
          <label class="field-label" for="draft-purgeGrams">Purga/Sop.</label>
          <div class="input-wrap">
            <input id="draft-purgeGrams" class="input num" type="number" min="0" step="0.5" value="${esc(d.purgeGrams)}" data-field="purgeGrams" data-num="true" />
            <span class="input-adorn right">g</span>
          </div>
        </div><div class="field">
            <label class="field-label" for="draft-prepMinutes">Tu tiempo activo</label>
            <div class="input-wrap">
              <input id="draft-prepMinutes" class="input num" type="number" min="0" step="5" value="${esc(d.prepMinutes)}" data-field="prepMinutes" data-num="true" />
              <span class="input-adorn right">min</span>
            </div>
          </div><div class="field">
            <label class="field-label" for="draft-flatPostProcess">Post-proceso fijo</label>
            <div class="input-wrap prefix">
              <span class="input-adorn left">$</span>
              <input id="draft-flatPostProcess" class="input num" type="number" min="0" step="0.25" value="${esc(d.flatPostProcess)}" data-field="flatPostProcess" data-num="true" />
            </div>
          </div>
          <div class="field">
            <label class="field-label" for="draft-failurePct">Reserva fallo / merma</label>
            <div class="input-wrap">
              <input id="draft-failurePct" class="input num" type="number" min="0" max="60" step="1" value="${esc(d.failurePct)}" data-field="failurePct" data-num="true" />
              <span class="input-adorn right">%</span>
            </div>
          </div>
          <div class="field">
            <label class="field-label" for="draft-extrasCost">Empaque / hardware</label>
            <div class="input-wrap prefix">
              <span class="input-adorn left">$</span>
              <input id="draft-extrasCost" class="input num" type="number" min="0" step="0.25" value="${esc(d.extrasCost)}" data-field="extrasCost" data-num="true" />
            </div>
          </div>
          <div class="field full">
            <label class="field-label" for="draft-extrasNote">Detalle incluido (visible en WhatsApp)</label>
            <input id="draft-extrasNote" class="input" type="text" placeholder="Ej. Incluye imanes, argolla y caja de regalo" value="${esc(d.extrasNote)}" data-field="extrasNote" />
          </div>
        </div>
      </div>
    </section>

    
    ` : ''}
    ${calcStep === 3 ? `
      <section class="card"><div class="field-grid"><div class="field">
          <label class="field-label" for="draft-discountPct">Descuento lote</label>
          <div class="input-wrap">
            <input id="draft-discountPct" class="input num" type="number" min="0" max="90" step="1" value="${esc(d.discountPct)}" data-field="discountPct" data-num="true" />
            <span class="input-adorn right">%</span>
          </div>
        </div></div></section>
      <!-- Precio y Ganancia (Accordion) -->
    <section class="card">
      <div>
        <div class="segmented" style="margin-bottom:12px;">
          <button type="button" class="seg-btn ${d.pricingMode !== 'margin' ? 'active' : ''}" data-pricing-mode="markup">
            Markup (% sobre costo)
          </button>
          <button type="button" class="seg-btn ${d.pricingMode === 'margin' ? 'active' : ''}" data-pricing-mode="margin">
            Margen (% sobre venta)
          </button>
        </div>

        <div class="field">
          <label class="field-label" for="draft-profitPct">
            <span>Porcentaje objetivo</span>
            <strong class="tabular" id="profit-pct-label" style="color:var(--accent);">${Number(d.profitPct || 0)}%</strong>
          </label>
          <input id="draft-profitPct-range" class="range-input" type="range" min="0" max="${d.pricingMode === 'margin' ? 85 : 250}" step="5" value="${Math.min(d.pricingMode === 'margin' ? 85 : 250, Number(d.profitPct || 0))}" />
          <div class="chip-row">
            ${presets
              .map(
                (p) =>
                  `<button type="button" class="chip ${Number(d.profitPct) === p.pct ? 'active' : ''}" data-profit-preset="${p.pct}">${p.label}</button>`
              )
              .join('')}
          </div>
          <span class="field-hint" id="pricing-helper-readout">
            ${
              d.pricingMode === 'margin'
                ? `Equivale a ${calc.effectiveMarkupPct.toFixed(0)}% sobre costo · ${formatUsd(calc.profitPerHour)}/h de ganancia`
                : `Margen real sobre venta: ${calc.effectiveMarginPct.toFixed(1)}% · ${formatUsd(calc.profitPerHour)}/h de ganancia`
            }
          </span>
        </div>

        <div class="field-grid" style="margin-top:12px;">
          <div class="field">
            <label class="field-label" for="draft-profitPct">Ajuste exacto (%)</label>
            <div class="input-wrap">
              <input id="draft-profitPct" class="input num" type="number" min="0" max="${d.pricingMode === 'margin' ? 95 : 500}" step="1" value="${esc(d.profitPct)}" data-field="profitPct" data-num="true" />
              <span class="input-adorn right">%</span>
            </div>
          </div>
          
          
        </div>
      </div>
    </section>
  
      <section class="card accordion-card ${openAccordions.priceAdv ? 'open' : ''}">
  <button type="button" class="accordion-trigger" data-toggle="priceAdv">
    <h2 class="card-title">Ajustes avanzados</h2>
    <span class="accordion-chevron">${ICONS.chevronDown}</span>
  </button>
  <div class="accordion-body"><div class="field-grid"><div class="field">
            <label class="field-label" for="draft-rounding">Redondeo hacia arriba</label>
            <select id="draft-rounding" class="select" data-field="rounding">
              <option value="none" ${d.rounding === 'none' ? 'selected' : ''}>Exacto ($0.01)</option>
              <option value="0.5" ${d.rounding === '0.5' ? 'selected' : ''}>Múltiplo de $0.50</option>
              <option value="1" ${d.rounding === '1' ? 'selected' : ''}>Dólar entero ($1)</option>
              <option value="5" ${d.rounding === '5' ? 'selected' : ''}>Múltiplo de $5</option>
            </select>
          </div><div class="field full">
            <label class="field-label" for="draft-minPrice">Precio mínimo por pieza (USD)</label>
            <div class="input-wrap prefix">
              <span class="input-adorn left">$</span>
              <input id="draft-minPrice" class="input num" type="number" min="0" step="0.5" value="${esc(d.minPrice)}" data-field="minPrice" data-num="true" />
            </div>
          </div></div></div>
</section>
      <button type="button" class="btn btn-ghost btn-full" data-action="save-quote">Guardar cotización</button>
    ` : ''}
  `;
}

function renderSummaryBar() {
  const calc = calculateCost(state.draft, state.printers, state.brand);
  return `
    <div class="summary-bar" role="region" aria-label="Resumen de cotización">
      <button type="button" class="summary-price-btn" data-action="open-breakdown">
        <div class="summary-top-row">
          <span class="summary-usd" id="live-summary-usd">${formatUsd(calc.totalFinalPrice)}</span>
          <span class="summary-ves ${state.brand.showVes && calc.vesRate > 0 ? '' : 'hidden'}" id="live-summary-ves">
            ${state.brand.showVes && calc.vesRate > 0 ? formatVes(calc.totalFinalVes, state.brand.vesLabel) : ''}
          </span>
        </div>
        <span class="summary-sub" id="live-summary-sub">
          Costo ${formatUsd(calc.totalBaseCost)} · Ganancia +${formatUsd(calc.totalProfit)} (${calc.effectiveMarginPct.toFixed(0)}%)
        </span>
      </button>
      <div class="summary-actions">
        <button type="button" class="icon-btn" data-action="open-breakdown" title="Ver desglose completo" aria-label="Ver desglose">
          ${ICONS.chevronUp}
        </button>
        ${calcStep > 1 ? `<button type="button" class="btn btn-ghost btn-sm" data-step="${calcStep - 1}">Atrás</button>` : ''}
        ${calcStep < 3 ? `<button type="button" class="btn btn-primary btn-sm" data-step="${calcStep + 1}">Siguiente</button>` : `<button type="button" class="btn-wa" data-action="quick-whatsapp">
          ${ICONS.whatsapp}<span>Cotizar</span>
        </button>`}
      </div>
    </div>
  `;
}

function renderHistoryTab() {
  const totalQuotes = state.quotes.length;
  const approvedCount = state.quotes.filter((q) => q.status === 'aprobada' || q.status === 'impresa').length;
  const totalValue = state.quotes.reduce((s, q) => s + Number(q.summary?.totalPrice || 0), 0);

  const q = historySearch.trim().toLowerCase();
  const filtered = state.quotes.filter((item) => {
    if (historyFilter !== 'todas' && item.status !== historyFilter) return false;
    if (!q) return true;
    return (
      (item.summary?.modelName || '').toLowerCase().includes(q) ||
      (item.summary?.clientName || '').toLowerCase().includes(q)
    );
  });

  const filters = ['todas', 'borrador', 'enviada', 'aprobada', 'impresa'];
  const statusLabels = {
    todas: 'Todas',
    borrador: 'Borrador',
    enviada: 'Enviada',
    aprobada: 'Aprobada',
    impresa: 'Impresa',
  };

  return `
    <div class="kpi-strip">
      <div class="kpi-box">
        <div class="kpi-num">${totalQuotes}</div>
        <div class="kpi-label">Cotizaciones</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-num">${approvedCount}</div>
        <div class="kpi-label">Cerradas</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-num">${formatUsd(totalValue)}</div>
        <div class="kpi-label">Volumen</div>
      </div>
    </div>

    <section class="card" style="padding:12px;">
      <div class="input-wrap prefix">
        <span class="input-adorn left">${ICONS.search}</span>
        <input id="history-search" class="input" type="search" placeholder="Buscar por modelo o cliente..." value="${esc(historySearch)}" style="padding-left:38px;" />
      </div>
      <div class="chip-row">
        ${filters
          .map(
            (f) => `<button type="button" class="chip ${historyFilter === f ? 'active' : ''}" data-history-filter="${f}">${statusLabels[f]}</button>`
          )
          .join('')}
      </div>
    </section>

    ${
      filtered.length === 0
        ? `<div class="empty-state">
            ${ICONS.history}
            <h3>${totalQuotes === 0 ? 'Aún no tienes cotizaciones' : 'Sin resultados'}</h3>
            <p>${totalQuotes === 0 ? 'Calcula una pieza y pulsa "Guardar" dentro del desglose para llevar el control.' : 'Prueba con otro filtro o búsqueda.'}</p>
            ${totalQuotes === 0 ? `<button type="button" class="btn btn-primary btn-sm" data-nav="calc">Ir a calcular</button>` : ''}
          </div>`
        : `<div class="list-stack">
            ${filtered
              .map((item) => {
                const s = item.summary || {};
                const vesNow = state.brand.showVes && state.brand.vesRate > 0 ? s.totalPrice * state.brand.vesRate : 0;
                return `
                <article class="item-card">
                  <div class="item-card-top">
                    ${
                      s.coverUrl
                        ? `<img src="${esc(s.coverUrl)}" alt="" class="item-thumb" />`
                        : `<div class="item-thumb">${ICONS.printer}</div>`
                    }
                    <div class="item-info">
                      <h3 class="item-title">${esc(s.modelName || 'Sin título')}</h3>
                      <div class="item-sub">
                        ${s.clientName ? `${esc(s.clientName)} · ` : ''}${s.qty || 1} u. · ${Number(s.grams || 0).toFixed(0)} g · ${formatDuration(
                  (s.hours || 0) * 3600
                )}
                      </div>
                    </div>
                    <div class="item-price">
                      <div class="item-price-main">${formatUsd(s.totalPrice || 0)}</div>
                      ${vesNow > 0 ? `<div class="item-price-sub">${formatVes(vesNow, state.brand.vesLabel)}</div>` : ''}
                    </div>
                  </div>
                  <div class="item-actions">
                    <button type="button" class="status-pill ${esc(item.status)}" data-action="cycle-status" data-id="${esc(item.id)}" title="Cambiar estado">
                      ${statusLabels[item.status] || 'Borrador'}
                    </button>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="icon-btn" style="width:32px;height:32px;" data-action="load-quote" data-id="${esc(item.id)}" title="Editar">${ICONS.edit}</button>
                      <button type="button" class="icon-btn" style="width:32px;height:32px;" data-action="dup-quote" data-id="${esc(item.id)}" title="Duplicar">${ICONS.duplicate}</button>
                      <button type="button" class="icon-btn" style="width:32px;height:32px;color:var(--accent);" data-action="wa-quote" data-id="${esc(item.id)}" title="WhatsApp">${ICONS.whatsapp}</button>
                      <button type="button" class="icon-btn danger" style="width:32px;height:32px;" data-action="del-quote" data-id="${esc(item.id)}" title="Eliminar">${ICONS.trash}</button>
                    </div>
                  </div>
                </article>`;
              })
              .join('')}
          </div>`
    }
  `;
}

function renderCatalogTab() {
  return `
    <div class="segmented">
      <button type="button" class="seg-btn ${catalogTab === 'filaments' ? 'active' : ''}" data-catalog-tab="filaments">
        ${ICONS.spool}<span>Filamentos (${state.filaments.length})</span>
      </button>
      <button type="button" class="seg-btn ${catalogTab === 'printers' ? 'active' : ''}" data-catalog-tab="printers">
        ${ICONS.printer}<span>Impresoras (${state.printers.length})</span>
      </button>
    </div>

    ${
      catalogTab === 'filaments'
        ? `
      <button type="button" class="btn btn-primary btn-full" data-action="add-spool">
        ${ICONS.plus}<span>Nueva bobina de filamento</span>
      </button>
      <div class="list-stack">
        ${state.filaments
          .map((sp) => {
            const perGram = (sp.pricePerKg || 0) / Math.max(1, sp.spoolGrams || 1000);
            return `
            <article class="item-card">
              <div class="item-card-top">
                <div class="item-thumb" style="background:var(--bg-input);">
                  <span class="color-dot" style="width:24px;height:24px;background:${esc(sp.color || '#10B981')};"></span>
                </div>
                <div class="item-info">
                  <h3 class="item-title">${esc(sp.name)}</h3>
                  <div class="item-sub">${esc(sp.type)} · Bobina ${sp.spoolGrams || 1000} g</div>
                </div>
                <div class="item-price">
                  <div class="item-price-main">${formatUsd(sp.pricePerKg)}/kg</div>
                  <div class="item-price-sub">$${perGram.toFixed(3)}/g</div>
                </div>
              </div>
              <div class="item-actions">
                <span class="badge">${esc(sp.type)}</span>
                <div style="display:flex;gap:6px;">
                  <button type="button" class="icon-btn" style="width:32px;height:32px;" data-action="edit-spool" data-id="${esc(sp.id)}" title="Editar">${ICONS.edit}</button>
                  <button type="button" class="icon-btn danger" style="width:32px;height:32px;" data-action="del-spool" data-id="${esc(sp.id)}" ${state.filaments.length <= 1 ? 'disabled style="width:32px;height:32px;opacity:0.35;"' : ''} title="Eliminar">${ICONS.trash}</button>
                </div>
              </div>
            </article>`;
          })
          .join('')}
      </div>`
        : `
      <button type="button" class="btn btn-primary btn-full" data-action="add-printer">
        ${ICONS.plus}<span>Nueva impresora 3D</span>
      </button>
      <div class="list-stack">
        ${state.printers
          .map((p) => {
            const r = getPrinterHourlyRates(p, state.brand.defaultElectricityRate);
            return `
            <article class="item-card">
              <div class="item-card-top">
                <div class="item-thumb">${ICONS.printer}</div>
                <div class="item-info">
                  <h3 class="item-title">${esc(p.name)}</h3>
                  <div class="item-sub">${p.watts} W · ${formatUsd(p.price)} / ${p.lifeHours} h vida útil</div>
                </div>
                <div class="item-price">
                  <div class="item-price-main">${formatUsd(r.totalPerHr)}/h</div>
                  <div class="item-price-sub">luz ${formatUsd(r.electricityPerHr)}/h</div>
                </div>
              </div>
              <div class="item-actions">
                <span class="badge">Desg. ${formatUsd(r.depreciationPerHr)}/h · Mant. ${formatUsd(r.maintenancePerHr)}/h</span>
                <div style="display:flex;gap:6px;">
                  <button type="button" class="icon-btn" style="width:32px;height:32px;" data-action="edit-printer" data-id="${esc(p.id)}" title="Editar">${ICONS.edit}</button>
                  <button type="button" class="icon-btn danger" style="width:32px;height:32px;" data-action="del-printer" data-id="${esc(p.id)}" ${state.printers.length <= 1 ? 'disabled style="width:32px;height:32px;opacity:0.35;"' : ''} title="Eliminar">${ICONS.trash}</button>
                </div>
              </div>
            </article>`;
          })
          .join('')}
      </div>`
    }
  `;
}

function renderBrandTab() {
  const b = state.brand;
  return `
    <!-- Brand Identity Card -->
    <section class="card">
      <div class="card-header">
        <div class="card-title-group">
          <span class="card-icon">${ICONS.palette}</span>
          <div>
            <h2 class="card-title">Marca de tu negocio</h2>
            <span class="card-sub">Personaliza nombre, logo, color y WhatsApp</span>
          </div>
        </div>
      </div>

      <div class="brand-preview-banner">
        <img src="${esc(getLogoSrc())}" alt="Logo" class="brand-preview-logo" />
        <div style="min-width:0;flex:1;">
          <div style="font-family:var(--font-display);font-size:19px;font-weight:700;letter-spacing:-0.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(b.name || 'TRiDY')}</div>
          <div style="font-size:12.5px;color:var(--text-secondary);">${esc(b.tagline || 'Estudio de Impresión 3D')}</div>
        </div>
      </div>

      <div class="field-grid">
        <div class="field full">
          <label class="field-label" for="brand-name">Nombre del negocio</label>
          <input id="brand-name" class="input" type="text" value="${esc(b.name)}" data-brand="name" placeholder="Ej. Mi Taller 3D" />
        </div>
        <div class="field full">
          <label class="field-label" for="brand-tagline">Subtítulo / slogan</label>
          <input id="brand-tagline" class="input" type="text" value="${esc(b.tagline)}" data-brand="tagline" placeholder="Ej. Prototipos y regalos personalizados" />
        </div>
        <div class="field">
          <label class="field-label" for="brand-whatsapp">WhatsApp (opcional)</label>
          <input id="brand-whatsapp" class="input" type="tel" value="${esc(b.whatsapp)}" data-brand="whatsapp" placeholder="584124755165" />
        </div>
        <div class="field">
          <label class="field-label" for="brand-instagram">Instagram</label>
          <input id="brand-instagram" class="input" type="text" value="${esc(b.instagram)}" data-brand="instagram" placeholder="@somostridy" />
        </div>
        <div class="field full">
          <label class="field-label">Color de acento</label>
          <div class="swatch-row">
            ${ACCENT_THEMES.map(
              (t) => `
              <button type="button" class="swatch-btn ${b.accentId === t.id ? 'active' : ''}" style="background:${t.hex};" data-accent="${t.id}" title="${esc(t.name)}" aria-label="${esc(t.name)}">
                ${b.accentId === t.id ? ICONS.check : ''}
              </button>
            `
            ).join('')}
          </div>
        </div>
        <div class="field full">
          <label class="field-label">Logo personalizado</label>
          <div style="display:flex;gap:8px;">
            <label class="btn btn-secondary btn-sm" style="flex:1;cursor:pointer;">
              ${ICONS.upload}<span>Subir imagen</span>
              <input id="input-brand-logo" type="file" accept="image/*" class="hidden" />
            </label>
            ${
              b.logoDataUrl
                ? `<button type="button" class="btn btn-ghost btn-sm" data-action="reset-logo">Usar logo base</button>`
                : ''
            }
          </div>
        </div>
        <div class="field full">
          <label class="field-label" for="brand-quoteFooter">Nota al pie de la cotización</label>
          <textarea id="brand-quoteFooter" class="textarea" style="min-height:88px;" data-brand="quoteFooter">${esc(b.quoteFooter)}</textarea>
        </div>
      </div>
    </section>

    <!-- Moneda & Tasa Venezuela -->
    <section class="card">
      <div class="card-header">
        <div class="card-title-group">
          <span class="card-icon">${ICONS.scale}</span>
          <div>
            <h2 class="card-title">Moneda y tasa Bs. (VES)</h2>
            <span class="card-sub">Conversión automática en vivo</span>
          </div>
        </div>
      </div>
      <div class="toggle-row">
        <div>
          <div style="font-size:14px;font-weight:600;">Mostrar equivalente en Bolívares</div>
          <div class="field-hint">Aparece en la barra inferior y cotizaciones de WhatsApp</div>
        </div>
        <button type="button" class="switch ${b.showVes ? 'on' : ''}" data-action="toggle-ves" role="switch" aria-checked="${b.showVes}"></button>
      </div>
      <div class="field-grid" style="margin-top:10px;">
        <div class="field full">
          <div class="row-between" style="margin-bottom:4px;">
            <label class="field-label" for="brand-vesSource" style="margin:0;">Referencia automática</label>
            <button type="button" class="mini-link-btn" data-action="refresh-rates" ${liveRates.loading ? 'disabled' : ''}>
              ${liveRates.loading ? 'Actualizando...' : 'Actualizar BCV / Binance'}
            </button>
          </div>
          <select id="brand-vesSource" class="select" data-brand="vesSource">
            <option value="manual" ${(b.vesSource || 'manual') === 'manual' ? 'selected' : ''}>Manual (tú defines la tasa)</option>
            <option value="bcv" ${b.vesSource === 'bcv' ? 'selected' : ''}>BCV Oficial (automática)</option>
            <option value="binance" ${b.vesSource === 'binance' ? 'selected' : ''}>Binance P2P USDT/VES (automática)</option>
            <option value="paralelo" ${b.vesSource === 'paralelo' ? 'selected' : ''}>Paralelo (referencia automática)</option>
          </select>
        </div>
        <div class="field full">
          ${renderLiveRatesGrid(true)}
        </div>
        <div class="field">
          <label class="field-label" for="brand-vesRate">Tasa del día (por $1)</label>
          <input id="brand-vesRate" class="input num" type="number" min="0" step="0.01" value="${esc(b.vesRate)}" data-brand="vesRate" data-num="true" />
        </div>
        <div class="field">
          <label class="field-label" for="brand-vesLabel">Etiqueta</label>
          <input id="brand-vesLabel" class="input" type="text" value="${esc(b.vesLabel)}" data-brand="vesLabel" placeholder="Bs." />
        </div>
      </div>
    </section>

    <!-- Defaults -->
    <section class="card">
      <div class="card-header">
        <div class="card-title-group">
          <span class="card-icon">${ICONS.calc}</span>
          <div>
            <h2 class="card-title">Valores por defecto</h2>
            <span class="card-sub">Se aplican al pulsar "Nueva cotización"</span>
          </div>
        </div>
      </div>
      <div class="field-grid">
        <div class="field">
          <label class="field-label" for="brand-defaultElectricityRate">Luz ($/kWh)</label>
          <input id="brand-defaultElectricityRate" class="input num" type="number" min="0" step="0.01" value="${esc(b.defaultElectricityRate)}" data-brand="defaultElectricityRate" data-num="true" />
        </div>
        <div class="field">
          <label class="field-label" for="brand-defaultLaborRate">Mano obra ($/h)</label>
          <input id="brand-defaultLaborRate" class="input num" type="number" min="0" step="0.5" value="${esc(b.defaultLaborRate)}" data-brand="defaultLaborRate" data-num="true" />
        </div>
        <div class="field">
          <label class="field-label" for="brand-defaultFailurePct">Riesgo fallo (%)</label>
          <input id="brand-defaultFailurePct" class="input num" type="number" min="0" step="1" value="${esc(b.defaultFailurePct)}" data-brand="defaultFailurePct" data-num="true" />
        </div>
        <div class="field">
          <label class="field-label" for="brand-defaultRounding">Redondeo</label>
          <select id="brand-defaultRounding" class="select" data-brand="defaultRounding">
            ${[['none', 'Exacto'], ['0.5', '$0.50'], ['1', '$1'], ['5', '$5']].map(([v, l]) => `<option value="${v}" ${b.defaultRounding === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="field-label" for="brand-defaultMinPrice">Precio mínimo ($)</label>
          <input id="brand-defaultMinPrice" class="input num" type="number" min="0" step="0.5" value="${esc(b.defaultMinPrice)}" data-brand="defaultMinPrice" data-num="true" />
        </div>
        <div class="field">
          <label class="field-label" for="brand-defaultPurgeGrams">Purga (g)</label>
          <input id="brand-defaultPurgeGrams" class="input num" type="number" min="0" step="0.5" value="${esc(b.defaultPurgeGrams)}" data-brand="defaultPurgeGrams" data-num="true" />
        </div>
        <div class="field">
          <label class="field-label" for="brand-defaultPrepMinutes">Preparación (min)</label>
          <input id="brand-defaultPrepMinutes" class="input num" type="number" min="0" step="5" value="${esc(b.defaultPrepMinutes)}" data-brand="defaultPrepMinutes" data-num="true" />
        </div>
        <div class="field">
          <label class="field-label" for="brand-defaultMarkupPct">Ganancia inicial (%)</label>
          <input id="brand-defaultMarkupPct" class="input num" type="number" min="0" step="5" value="${esc(b.defaultMarkupPct)}" data-brand="defaultMarkupPct" data-num="true" />
        </div>
      </div>
    </section>

    <!-- Sync between two phones -->
    <section class="card">
      <div class="card-header">
        <div class="card-title-group">
          <span class="card-icon">${ICONS.share}</span>
          <div>
            <h2 class="card-title">Sincronizar con otro teléfono</h2>
            <span class="card-sub">Comparte tu marca, bobinas, impresoras y tasa</span>
          </div>
        </div>
      </div>
      <p class="field-hint" style="margin:0 0 10px;">
        Genera un enlace con tu configuración actual para mandárselo por WhatsApp a tu esposa. Al abrirlo, su teléfono se actualiza al instante.
      </p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <button type="button" class="btn btn-primary btn-sm" data-action="share-sync-wa">
          ${ICONS.whatsapp}<span>Enviar enlace</span>
        </button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="copy-sync-link">
          ${ICONS.copy}<span>Copiar enlace</span>
        </button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="export-json">
          ${ICONS.download}<span>Respaldo JSON</span>
        </button>
        <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
          ${ICONS.upload}<span>Importar JSON</span>
          <input id="input-import-json" type="file" accept="application/json,.json" class="hidden" />
        </label>
      </div>
    </section>
  `;
}

function renderBottomNav() {
  const items = [
    { id: 'calc', label: 'Calcular', icon: ICONS.calc },
    { id: 'history', label: 'Historial', icon: ICONS.history },
    { id: 'catalog', label: 'Catálogo', icon: ICONS.spool },
    { id: 'brand', label: 'Ajustes', icon: ICONS.palette },
  ];
  return `
    <nav class="bottom-nav" aria-label="Navegación principal">
      ${items
        .map(
          (it) => `
        <button type="button" class="nav-item ${activeTab === it.id ? 'active' : ''}" data-nav="${it.id}">
          ${it.icon}
          <span>${it.label}</span>
        </button>`
        )
        .join('')}
    </nav>
  `;
}

function renderSheet() {
  const existing = document.querySelector('.sheet-backdrop');
  if (existing) existing.remove();
  if (!activeSheet) return;

  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  backdrop.dataset.action = 'close-sheet-backdrop';

  let content = '';
  if (activeSheet === 'breakdown') {
    const calc = calculateCost(state.draft, state.printers, state.brand);
    const denom = Math.max(0.01, calc.unitFinalPrice);
    const pct = (val) => Math.max(0, Math.min(100, (val / denom) * 100)).toFixed(1);
    content = `
      <div class="sheet-header">
        <h3 class="sheet-title">Desglose de la cotización</h3>
        <button type="button" class="icon-btn" data-action="close-sheet" aria-label="Cerrar">${ICONS.close}</button>
      </div>

      <div class="stacked-bar" aria-label="Composición del precio">
        <div class="stacked-seg" style="width:${pct(calc.materialCost)}%;background:var(--color-material);" title="Material"></div>
        <div class="stacked-seg" style="width:${pct(calc.machineCost)}%;background:var(--color-machine);" title="Máquina y luz"></div>
        <div class="stacked-seg" style="width:${pct(calc.laborCost)}%;background:var(--color-labor);" title="Mano de obra"></div>
        <div class="stacked-seg" style="width:${pct(calc.extrasCost + calc.riskCost)}%;background:var(--color-risk);" title="Extras y riesgo"></div>
        <div class="stacked-seg" style="width:${pct(Math.max(0, calc.unitProfit))}%;background:var(--color-profit);" title="Ganancia"></div>
      </div>

      <div class="breakdown-rows">
        <div class="breakdown-row">
          <span class="breakdown-label"><span class="breakdown-dot" style="background:var(--color-material);"></span>Material (${calc.totalGrams.toFixed(1)} g)</span>
          <span class="breakdown-val">${formatUsd(calc.materialCost)}</span>
        </div>
        <div class="breakdown-row">
          <span class="breakdown-label"><span class="breakdown-dot" style="background:var(--color-machine);"></span>Máquina y luz (${formatDuration(calc.totalHours * 3600)})</span>
          <span class="breakdown-val">${formatUsd(calc.machineCost)}</span>
        </div>
        <div class="breakdown-row" style="font-size:11.5px;color:var(--text-muted);padding-left:17px;">
          <span>Luz ${formatUsd(calc.electricityCost)} · Desg. ${formatUsd(calc.depreciationCost)} · Mant. ${formatUsd(calc.maintenanceCost)}</span>
        </div>
        <div class="breakdown-row">
          <span class="breakdown-label"><span class="breakdown-dot" style="background:var(--color-labor);"></span>Mano de obra y post-proceso</span>
          <span class="breakdown-val">${formatUsd(calc.laborCost)}</span>
        </div>
        <div class="breakdown-row">
          <span class="breakdown-label"><span class="breakdown-dot" style="background:var(--color-risk);"></span>Extras y riesgo (${calc.failurePct}%)</span>
          <span class="breakdown-val">${formatUsd(calc.extrasCost + calc.riskCost)}</span>
        </div>
        <div class="divider" style="margin:4px 0;"></div>
        <div class="breakdown-row">
          <span style="font-weight:600;color:var(--text-primary);">Costo base por unidad</span>
          <span class="breakdown-val">${formatUsd(calc.unitBaseCost)}</span>
        </div>
        <div class="breakdown-row">
          <span class="breakdown-label"><span class="breakdown-dot" style="background:var(--color-profit);"></span>Ganancia neta ${calc.qty > 1 ? `(${calc.qty} u.)` : ''}</span>
          <span class="breakdown-val" style="color:var(--color-profit);">+${formatUsd(calc.totalProfit)} (${calc.effectiveMarginPct.toFixed(1)}%)</span>
        </div>
      </div>

      <div class="breakdown-total">
        <div>
          <div style="font-size:11.5px;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.04em;font-weight:600;">
            Total ${calc.qty > 1 ? `(${calc.qty} unidades)` : 'a cobrar'}
          </div>
          ${
            state.brand.showVes && calc.vesRate > 0
              ? `<div style="font-size:13.5px;color:var(--accent);font-weight:600;font-variant-numeric:tabular-nums;">${formatVes(calc.totalFinalVes, state.brand.vesLabel)}</div>`
              : ''
          }
          ${calc.qty > 1 ? `<div style="font-size:11.5px;color:var(--text-secondary);">${formatUsd(calc.unitFinalPrice)} c/u</div>` : ''}
        </div>
        <div class="breakdown-total-price">${formatUsd(calc.totalFinalPrice)}</div>
      </div>

      <div class="sheet-btn-stack">
        <button type="button" class="btn btn-primary btn-full" data-action="wa-client">
          ${ICONS.whatsapp}<span>Enviar al cliente (WhatsApp)</span>
        </button>
        <button type="button" class="btn btn-secondary" data-action="save-quote">
          ${ICONS.save}<span>Guardar</span>
        </button>
        <button type="button" class="btn btn-secondary" data-action="copy-client-quote">
          ${ICONS.copy}<span>Copiar</span>
        </button>
        <button type="button" class="btn btn-ghost btn-full btn-sm" data-action="wa-internal">
          ${ICONS.share}<span>Enviar desglose interno (para ustedes)</span>
        </button>
      </div>
    `;
  } else if (activeSheet === 'rate') {
    const activeSrcLabel = VES_SOURCE_LABELS[state.brand.vesSource || 'manual'] || 'Manual';
    const updatedHint = state.brand.vesRateUpdatedAt
      ? `Última actualización: ${formatRateTime(state.brand.vesRateUpdatedAt)}`
      : 'Toca BCV o Binance para usar la tasa del día.';
    content = `
      <div class="sheet-header">
        <h3 class="sheet-title">Tasa del día (USD → ${esc(state.brand.vesLabel || 'Bs.')})</h3>
        <button type="button" class="icon-btn" data-action="close-sheet" aria-label="Cerrar">${ICONS.close}</button>
      </div>
      <div class="row-between" style="margin-bottom:8px;">
        <span class="field-hint" style="margin:0;">Activa: <strong>${esc(activeSrcLabel)}</strong> · ${esc(updatedHint)}</span>
        <button type="button" class="mini-link-btn" data-action="refresh-rates" ${liveRates.loading ? 'disabled' : ''}>
          ${liveRates.loading ? 'Consultando...' : 'Actualizar'}
        </button>
      </div>
      ${renderLiveRatesGrid(false)}
      <form id="rate-form" class="field" style="margin-top:12px;">
        <label class="field-label" for="quick-ves-rate">O escribe una tasa manual</label>
        <input id="quick-ves-rate" class="input num" type="number" step="0.01" min="0" value="${esc(state.brand.vesRate)}" style="font-size:22px;text-align:center;min-height:54px;" />
        <p class="field-hint">Se actualiza al instante en todos tus presupuestos e historial.</p>
        <button type="submit" class="btn btn-primary btn-full" style="margin-top:8px;">Guardar tasa manual</button>
      </form>
    `;
  } else if (activeSheet === 'filament') {
    const sp = editingCatalogItem || { id: '', name: '', type: 'PLA', color: '#10B981', pricePerKg: 22, spoolGrams: 1000 };
    content = `
      <div class="sheet-header">
        <h3 class="sheet-title">${sp.id ? 'Editar bobina' : 'Nueva bobina'}</h3>
        <button type="button" class="icon-btn" data-action="close-sheet" aria-label="Cerrar">${ICONS.close}</button>
      </div>
      <form id="spool-form" class="field-grid">
        <div class="field full">
          <label class="field-label" for="sp-name">Nombre</label>
          <input id="sp-name" class="input" type="text" required value="${esc(sp.name)}" placeholder="Ej. PLA Mate Negro" />
        </div>
        <div class="field">
          <label class="field-label" for="sp-type">Tipo</label>
          <select id="sp-type" class="select">
            ${['PLA', 'PLA+', 'PETG', 'ABS', 'ASA', 'TPU', 'PLA-CF', 'PETG-CF', 'PA', 'PC', 'Resina']
              .map((t) => `<option value="${t}" ${sp.type === t ? 'selected' : ''}>${t}</option>`)
              .join('')}
          </select>
        </div>
        <div class="field">
          <label class="field-label" for="sp-color">Color</label>
          <input id="sp-color" class="input" type="color" value="${esc(sp.color || '#10B981')}" style="padding:4px;height:42px;" />
        </div>
        <div class="field">
          <label class="field-label" for="sp-price">Precio por bobina ($)</label>
          <input id="sp-price" class="input num" type="number" min="1" step="0.5" required value="${esc(sp.pricePerKg)}" />
        </div>
        <div class="field">
          <label class="field-label" for="sp-grams">Peso bobina (g)</label>
          <input id="sp-grams" class="input num" type="number" min="100" step="50" required value="${esc(sp.spoolGrams || 1000)}" />
        </div>
        <div class="field full" style="margin-top:6px;">
          <button type="submit" class="btn btn-primary btn-full">Guardar bobina</button>
        </div>
      </form>
    `;
  } else if (activeSheet === 'printer') {
    const p = editingCatalogItem || { id: '', name: '', watts: 150, price: 450, lifeHours: 3500, maintenancePerHour: 0.08 };
    content = `
      <div class="sheet-header">
        <h3 class="sheet-title">${p.id ? 'Editar impresora' : 'Nueva impresora'}</h3>
        <button type="button" class="icon-btn" data-action="close-sheet" aria-label="Cerrar">${ICONS.close}</button>
      </div>
      <form id="printer-form" class="field-grid">
        <div class="field full">
          <label class="field-label" for="pr-name">Nombre / modelo</label>
          <input id="pr-name" class="input" type="text" required value="${esc(p.name)}" placeholder="Ej. Bambu Lab A1 Combo" />
        </div>
        <div class="field">
          <label class="field-label" for="pr-watts">Consumo medio (W)</label>
          <input id="pr-watts" class="input num" type="number" min="10" step="10" required value="${esc(p.watts)}" />
        </div>
        <div class="field">
          <label class="field-label" for="pr-price">Precio equipo ($)</label>
          <input id="pr-price" class="input num" type="number" min="50" step="10" required value="${esc(p.price)}" />
        </div>
        <div class="field">
          <label class="field-label" for="pr-life">Vida útil (horas)</label>
          <input id="pr-life" class="input num" type="number" min="200" step="100" required value="${esc(p.lifeHours)}" />
        </div>
        <div class="field">
          <label class="field-label" for="pr-maint">Mant. por hora ($)</label>
          <input id="pr-maint" class="input num" type="number" min="0" step="0.01" required value="${esc(p.maintenancePerHour)}" />
        </div>
        <div class="field full" style="margin-top:6px;">
          <button type="submit" class="btn btn-primary btn-full">Guardar impresora</button>
        </div>
      </form>
    `;
  }

  backdrop.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="sheet-handle"></div>${content}</div>`;
  document.body.appendChild(backdrop);
  bindSheetEvents(backdrop);
}

// ---------- Main Render ----------
function render() {
  applyTheme();
  const hasSummary = activeTab === 'calc';
  let pageContent = '';
  if (activeTab === 'calc') pageContent = renderCalculatorTab();
  else if (activeTab === 'history') pageContent = renderHistoryTab();
  else if (activeTab === 'catalog') pageContent = renderCatalogTab();
  else if (activeTab === 'brand') pageContent = renderBrandTab();

  appRoot.innerHTML = `
    ${renderHeader()}
    <main class="main-content ${hasSummary ? 'has-summary' : ''}">
      ${pageContent}
    </main>
    ${hasSummary ? renderSummaryBar() : ''}
    ${renderBottomNav()}
  `;

  bindEvents();
  if (activeSheet) renderSheet();
}

// ---------- Event Binding ----------
async function handleExtractLink(url) {
  const cleanUrl = (url || '').trim();
  if (!cleanUrl) {
    importStatus = { kind: 'warn', message: 'Pega primero un enlace de MakerWorld, Printables u otra página 3D.' };
    render();
    return;
  }
  state.draft.sourceUrl = cleanUrl;
  isExtracting = true;
  importStatus = null;
  render();

  try {
    const res = await fetch(`/api/extract?url=${encodeURIComponent(cleanUrl)}`);
    const data = await res.json();

    if (!data?.ok) {
      extractedModel = null;
      importStatus = {
        kind: data?.blocked ? 'warn' : 'err',
        blocked: Boolean(data?.blocked),
        message: data?.message || 'No se pudieron leer los datos de este enlace.',
      };
    } else {
      extractedModel = data;
      const selected =
        data.profiles?.find((p) => Number(p.id) === Number(data.selectedProfileId)) ||
        data.profiles?.[0] ||
        null;

      if (selected) {
        applyProfileToDraft(selected, {
          title: data.title,
          url: data.url || cleanUrl,
          source: data.source,
          license: data.license,
          coverUrl: selected.cover || data.coverUrl,
        });
        importStatus = {
          kind: data.partial ? 'warn' : 'ok',
          message:
            data.message ||
            `Listo: ${selected.grams.toFixed(1)} g · ${formatDuration(selected.seconds)} extraídos de ${data.source}.`,
        };
      } else {
        if (data.title) state.draft.modelName = data.title;
        if (data.coverUrl) state.draft.coverUrl = data.coverUrl;
        if (data.license) state.draft.license = data.license;
        importStatus = {
          kind: 'warn',
          blocked: true,
          message:
            data.message || 'Se obtuvo el título, pero no los gramos/tiempo. Ingresa los datos o sube el .3mf.',
        };
      }
    }
  } catch {
    importStatus = {
      kind: 'warn',
      blocked: true,
      message:
        'Sin conexión al extractor de enlaces en este entorno. Puedes abrir un archivo .3mf o pegar el texto de la ficha.',
    };
  } finally {
    isExtracting = false;
    persist();
    render();
  }
}

function bindEvents() {
  // Bottom nav
  appRoot.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.nav;
      activeSheet = null;
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  });

  // Import mode switch
  appRoot.querySelectorAll('[data-import-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      importMode = btn.dataset.importMode;
      render();
    });
  });

  // Link extract form
  const linkForm = document.getElementById('link-extract-form');
  if (linkForm) {
    linkForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('input-source-url');
      handleExtractLink(input?.value);
    });
  }

  // Profile switcher on MakerWorld models
  const profileSelect = document.getElementById('select-model-profile');
  if (profileSelect && extractedModel?.profiles) {
    profileSelect.addEventListener('change', () => {
      const pid = Number(profileSelect.value);
      const prof = extractedModel.profiles.find((p) => Number(p.id) === pid);
      if (prof) {
        extractedModel.selectedProfileId = pid;
        applyProfileToDraft(prof, {
          title: extractedModel.title,
          url: extractedModel.url,
          source: extractedModel.source,
          license: extractedModel.license,
          coverUrl: prof.cover || extractedModel.coverUrl,
        });
        importStatus = {
          kind: 'ok',
          message: `Perfil cambiado: ${prof.grams.toFixed(1)} g · ${formatDuration(prof.seconds)}.`,
        };
        render();
      }
    });
  }

  // File .3mf / .gcode upload
  const fileInput = document.getElementById('input-3mf-file');
  const dropzone = document.getElementById('file-dropzone');
  const handleFile = async (file) => {
    if (!file) return;
    try {
      const parsed = await parseThreeMfFile(file);
      if (!parsed.ok) {
        throw new Error('No se encontraron datos de peso o tiempo dentro de este archivo.');
      }
      extractedModel = {
        ok: true,
        source: parsed.source,
        title: parsed.title,
        coverUrl: parsed.coverUrl,
        needAms: parsed.needAms,
        license: '',
        profiles: [
          {
            id: 1,
            title: `${parsed.platesCount} placa(s)`,
            seconds: parsed.seconds,
            grams: parsed.grams,
            filaments: parsed.filaments,
            plates: parsed.plates,
          },
        ],
        selectedProfileId: 1,
      };
      applyProfileToDraft(extractedModel.profiles[0], {
        title: parsed.title,
        source: parsed.source,
        coverUrl: parsed.coverUrl,
        platesCount: parsed.platesCount,
      });
      importStatus = {
        kind: 'ok',
        message: `Leído de ${file.name}: ${parsed.grams.toFixed(1)} g · ${formatDuration(parsed.seconds)} (${parsed.platesCount} placa${parsed.platesCount > 1 ? 's' : ''}).`,
      };
      showToast('Archivo 3D importado');
    } catch (err) {
      importStatus = { kind: 'err', message: err?.message || 'No se pudo leer el archivo.' };
    }
    render();
  };

  if (fileInput) {
    fileInput.addEventListener('change', () => handleFile(fileInput.files?.[0]));
  }
  if (dropzone) {
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      handleFile(e.dataTransfer?.files?.[0]);
    });
  }

  // Paste textarea buffer
  const pasteArea = document.getElementById('input-paste-text');
  if (pasteArea) {
    pasteArea.addEventListener('input', () => {
      pasteBuffer = pasteArea.value;
    });
  }

  // Pasos de la cotización
  appRoot.querySelectorAll('[data-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      calcStep = Number(btn.dataset.step);
      render();
      window.scrollTo(0, 0);
    });
  });

  // Accordions
  appRoot.querySelectorAll('[data-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.toggle;
      openAccordions[key] = !openAccordions[key];
      btn.closest('.accordion-card')?.classList.toggle('open', openAccordions[key]);
    });
  });

  // Draft fields (surgical update -> preserves typing focus!)
  appRoot.querySelectorAll('[data-field]').forEach((el) => {
    const field = el.dataset.field;
    const isNum = el.dataset.num === 'true';
    const evt = el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(evt, () => {
      state.draft[field] = isNum ? (el.value === '' ? 0 : parseFloat(el.value)) : el.value;
      if (field === 'profitPct') {
        const range = document.getElementById('draft-profitPct-range');
        const lbl = document.getElementById('profit-pct-label');
        if (range) range.value = Math.min(Number(range.max), Number(state.draft.profitPct || 0));
        if (lbl) lbl.textContent = `${Number(state.draft.profitPct || 0)}%`;
      }
      persist();
      refreshLiveOutputs();
    });
  });

  // Profit range slider
  const profitRange = document.getElementById('draft-profitPct-range');
  if (profitRange) {
    profitRange.addEventListener('input', () => {
      state.draft.profitPct = Number(profitRange.value);
      const numEl = document.getElementById('draft-profitPct');
      const lbl = document.getElementById('profit-pct-label');
      if (numEl) numEl.value = state.draft.profitPct;
      if (lbl) lbl.textContent = `${state.draft.profitPct}%`;
      persist();
      refreshLiveOutputs();
    });
  }

  // Pricing mode toggle
  appRoot.querySelectorAll('[data-pricing-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.pricingMode;
      if (state.draft.pricingMode === mode) return;
      // Convert percentage sensibly so final price stays roughly consistent
      const cur = Number(state.draft.profitPct || 0);
      if (mode === 'margin' && cur > 0) {
        state.draft.profitPct = Math.round((cur / (100 + cur)) * 100);
      } else if (mode === 'markup' && cur > 0 && cur < 95) {
        state.draft.profitPct = Math.round((cur / (100 - cur)) * 100);
      }
      state.draft.pricingMode = mode;
      persist();
      render();
    });
  });

  // Profit preset chips
  appRoot.querySelectorAll('[data-profit-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.draft.profitPct = Number(btn.dataset.profitPreset);
      persist();
      render();
    });
  });

  // Filament line inputs
  appRoot.querySelectorAll('[data-line-action]').forEach((el) => {
    const idx = Number(el.dataset.idx);
    const act = el.dataset.lineAction;
    if (act === 'spool') {
      el.addEventListener('change', () => {
        const sp = state.filaments.find((f) => f.id === el.value);
        if (sp && state.draft.filaments[idx]) {
          state.draft.filaments[idx].filamentId = sp.id;
          state.draft.filaments[idx].label = sp.name;
          state.draft.filaments[idx].color = sp.color;
          state.draft.filaments[idx].pricePerKg = sp.pricePerKg;
          persist();
          render();
        }
      });
    } else {
      el.addEventListener('input', () => {
        if (!state.draft.filaments[idx]) return;
        state.draft.filaments[idx][act] = el.value === '' ? 0 : parseFloat(el.value);
        persist();
        refreshLiveOutputs();
      });
    }
  });

  // Brand inputs (live update without full re-render on text typing)
  appRoot.querySelectorAll('[data-brand]').forEach((el) => {
    const key = el.dataset.brand;
    const isNum = el.dataset.num === 'true';
    el.addEventListener('input', () => {
      state.brand[key] = isNum ? (el.value === '' ? 0 : parseFloat(el.value)) : el.value;
      if (key === 'name') {
        const h1 = document.querySelector('.brand-name');
        if (h1) h1.textContent = state.brand.name || 'TRiDY';
        document.title = `${state.brand.name || 'TRiDY'} · Calculadora 3D`;
      }
      if (key === 'tagline') {
        const tg = document.querySelector('.brand-tagline');
        if (tg) tg.textContent = state.brand.tagline || '';
      }
      if (key === 'vesRate') {
        state.brand.vesSource = 'manual';
        const sel = document.getElementById('brand-vesSource');
        if (sel) sel.value = 'manual';
      }
      if (key === 'vesSource' && el.value !== 'manual') {
        if (liveRates[el.value]) {
          state.brand.vesRate = Number(liveRates[el.value].rate);
          state.brand.vesRateUpdatedAt = liveRates[el.value].updatedAt || liveRates.fetchedAt || new Date().toISOString();
          const rateInput = document.getElementById('brand-vesRate');
          if (rateInput) rateInput.value = state.brand.vesRate;
        } else {
          fetchLiveRates({ notify: true, applyActive: true });
        }
      }
      if (key === 'vesRate' || key === 'vesLabel' || key === 'vesSource') {
        refreshLiveOutputs();
      }
      if (BASE_FIELDS[key]) state.draft[BASE_FIELDS[key]] = state.brand[key];
      persist();
    });
  });

  // Brand color accent swatches
  appRoot.querySelectorAll('[data-accent]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.brand.accentId = btn.dataset.accent;
      persist(true);
      render();
    });
  });

  // Brand logo upload
  const logoInput = document.getElementById('input-brand-logo');
  if (logoInput) {
    logoInput.addEventListener('change', async () => {
      const file = logoInput.files?.[0];
      if (!file) return;
      try {
        state.brand.logoDataUrl = await resizeImageToDataUrl(file, 220);
        persist(true);
        render();
        showToast('Logo actualizado');
      } catch {
        showToast('No se pudo cargar esa imagen');
      }
    });
  }

  // Import JSON backup
  const jsonInput = document.getElementById('input-import-json');
  if (jsonInput) {
    jsonInput.addEventListener('change', async () => {
      const file = jsonInput.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (parsed.brand) state.brand = { ...DEFAULT_BRAND, ...parsed.brand };
        if (Array.isArray(parsed.filaments) && parsed.filaments.length) state.filaments = parsed.filaments;
        if (Array.isArray(parsed.printers) && parsed.printers.length) state.printers = parsed.printers;
        if (Array.isArray(parsed.quotes)) state.quotes = parsed.quotes;
        syncHiddenRates();
        persist(true);
        render();
        showToast('Respaldo importado con éxito');
      } catch {
        showToast('Archivo JSON inválido');
      }
    });
  }

  // History search & filter
  const histSearch = document.getElementById('history-search');
  if (histSearch) {
    histSearch.addEventListener('input', () => {
      historySearch = histSearch.value;
      const caret = histSearch.selectionStart;
      render();
      const next = document.getElementById('history-search');
      if (next) {
        next.focus();
        next.setSelectionRange(caret, caret);
      }
    });
  }

  appRoot.querySelectorAll('[data-history-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      historyFilter = btn.dataset.historyFilter;
      render();
    });
  });

  // Catalog sub-tabs
  appRoot.querySelectorAll('[data-catalog-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      catalogTab = btn.dataset.catalogTab;
      render();
    });
  });

  // Generic data-action buttons
  appRoot.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.action;
      const id = btn.dataset.id;

      if (act === 'open-rate') {
        activeSheet = 'rate';
        renderSheet();
        if (!liveRates.bcv && !liveRates.binance && !liveRates.loading) {
          fetchLiveRates({ applyActive: true });
        }
      } else if (act === 'refresh-rates') {
        fetchLiveRates({ notify: true, applyActive: true });
      } else if (act === 'apply-rate-source') {
        const src = btn.dataset.source;
        if (src) applySelectedVesSource(src);
      } else if (act === 'open-breakdown') {
        activeSheet = 'breakdown';
        renderSheet();
      } else if (act === 'quick-whatsapp') {
        const calc = calculateCost(state.draft, state.printers, state.brand);
        openWhatsapp(buildWhatsappQuote(state.draft, calc, state.brand, false));
      } else if (act === 'reset-draft') {
        resetDraft();
      } else if (act === 'parse-paste') {
        const parsed = parsePastedText(pasteBuffer);
        if (!parsed) {
          importStatus = {
            kind: 'warn',
            message: 'No detectamos gramos ni tiempo en el texto. Prueba incluir ej. "2 h 15 min" o "65 g".',
          };
        } else {
          extractedModel = {
            ok: true,
            source: 'texto',
            title: parsed.title || state.draft.modelName || 'Pieza 3D',
            coverUrl: '',
            license: '',
            needAms: parsed.filaments.length > 1,
            profiles: [
              {
                id: 1,
                title: 'Texto detectado',
                seconds: parsed.seconds,
                grams: parsed.grams,
                filaments: parsed.filaments,
                plates: Array.from({ length: parsed.platesCount }, (_, i) => ({ index: i + 1 })),
              },
            ],
            selectedProfileId: 1,
          };
          applyProfileToDraft(extractedModel.profiles[0], {
            title: parsed.title || state.draft.modelName,
            source: 'texto',
            platesCount: parsed.platesCount,
          });
          importStatus = {
            kind: 'ok',
            message: `Detectado: ${parsed.grams.toFixed(1)} g · ${formatDuration(parsed.seconds)}. Revisa el material y listo.`,
          };
        }
        render();
      } else if (act === 'add-filament-line') {
        const sp = state.filaments[state.draft.filaments.length % state.filaments.length] || state.filaments[0];
        state.draft.filaments.push({
          id: uid('fl'),
          filamentId: sp?.id || '',
          label: sp?.name || 'PLA',
          color: sp?.color || '#10B981',
          grams: 20,
          pricePerKg: sp?.pricePerKg ?? 20,
        });
        persist();
        render();
      } else if (act === 'remove-filament-line') {
        if (state.draft.filaments.length > 1) {
          state.draft.filaments.splice(Number(btn.dataset.idx), 1);
          persist();
          render();
        }
      } else if (act === 'cycle-status') {
        const order = ['borrador', 'enviada', 'aprobada', 'impresa'];
        const qt = state.quotes.find((x) => x.id === id);
        if (qt) {
          qt.status = order[(order.indexOf(qt.status) + 1) % order.length];
          persist(true);
          render();
        }
      } else if (act === 'save-quote') {
        saveCurrentQuote();
        render();
      } else if (act === 'load-quote') {
        const qt = state.quotes.find((x) => x.id === id);
        if (qt?.draft) {
          state.draft = JSON.parse(JSON.stringify(qt.draft));
          extractedModel = null;
          importStatus = null;
          syncHiddenRates();
          calcStep = 2;
          activeTab = 'calc';
          render();
          showToast('Cotización cargada');
        }
      } else if (act === 'dup-quote') {
        const qt = state.quotes.find((x) => x.id === id);
        if (qt) {
          const copy = JSON.parse(JSON.stringify(qt));
          copy.id = uid('qt');
          copy.draft.id = copy.id;
          copy.status = 'borrador';
          copy.createdAt = new Date().toISOString();
          copy.summary.modelName = `${copy.summary.modelName} (copia)`;
          copy.draft.modelName = copy.summary.modelName;
          // Una copia es una cotización nueva: usa los precios y tarifas de hoy
          copy.draft.electricityRate = state.brand.defaultElectricityRate;
          copy.draft.laborRate = state.brand.defaultLaborRate;
          copy.summary = buildSummary(copy.draft, calculateCost(copy.draft, state.printers, state.brand));
          state.quotes.unshift(copy);
          persist(true);
          render();
          showToast('Cotización duplicada');
        }
      } else if (act === 'wa-quote') {
        const qt = state.quotes.find((x) => x.id === id);
        if (qt?.draft) {
          const calc = calculateSavedQuote(qt, state.printers, state.brand);
          openWhatsapp(buildWhatsappQuote(qt.draft, calc, state.brand, false));
        }
      } else if (act === 'del-quote') {
        state.quotes = state.quotes.filter((x) => x.id !== id);
        persist(true);
        render();
        showToast('Eliminada');
      } else if (act === 'add-spool') {
        editingCatalogItem = null;
        activeSheet = 'filament';
        renderSheet();
      } else if (act === 'edit-spool') {
        editingCatalogItem = { ...state.filaments.find((s) => s.id === id) };
        activeSheet = 'filament';
        renderSheet();
      } else if (act === 'del-spool') {
        if (state.filaments.length > 1) {
          state.filaments = state.filaments.filter((s) => s.id !== id);
          persist(true);
          render();
          showToast('Bobina eliminada');
        }
      } else if (act === 'add-printer') {
        editingCatalogItem = null;
        activeSheet = 'printer';
        renderSheet();
      } else if (act === 'edit-printer') {
        editingCatalogItem = { ...state.printers.find((p) => p.id === id) };
        activeSheet = 'printer';
        renderSheet();
      } else if (act === 'del-printer') {
        if (state.printers.length > 1) {
          state.printers = state.printers.filter((p) => p.id !== id);
          if (!state.printers.some((p) => p.id === state.draft.printerId)) {
            state.draft.printerId = state.printers[0].id;
          }
          persist(true);
          render();
          showToast('Impresora eliminada');
        }
      } else if (act === 'toggle-ves') {
        state.brand.showVes = !state.brand.showVes;
        persist(true);
        render();
      } else if (act === 'reset-logo') {
        state.brand.logoDataUrl = '';
        persist(true);
        render();
        showToast('Logo restaurado');
      } else if (act === 'copy-sync-link') {
        copyText(buildSyncShareUrl(state), 'Enlace de sincronización copiado');
      } else if (act === 'share-sync-wa') {
        const url = buildSyncShareUrl(state);
        openWhatsapp(`Aquí tienes el enlace para sincronizar los precios y la marca de *${state.brand.name}* en tu teléfono:\n\n${url}`);
      } else if (act === 'export-json') {
        const blob = new Blob([JSON.stringify(exportSettingsPayload(state), null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${(state.brand.name || 'tridy').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-respaldo.json`;
        a.click();
        URL.revokeObjectURL(a.href);
        showToast('Respaldo descargado');
      }
    });
  });
}

function bindSheetEvents(backdrop) {
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      activeSheet = null;
      renderSheet();
    }
  });

  backdrop.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.action;
      if (act === 'close-sheet') {
        activeSheet = null;
        renderSheet();
      } else if (act === 'refresh-rates') {
        fetchLiveRates({ notify: true, applyActive: true });
      } else if (act === 'apply-rate-source') {
        const src = btn.dataset.source;
        if (src && applySelectedVesSource(src)) {
          activeSheet = null;
          renderSheet();
        }
      } else if (act === 'save-quote') {
        saveCurrentQuote();
      } else if (act === 'wa-client') {
        const calc = calculateCost(state.draft, state.printers, state.brand);
        openWhatsapp(buildWhatsappQuote(state.draft, calc, state.brand, false));
      } else if (act === 'wa-internal') {
        const calc = calculateCost(state.draft, state.printers, state.brand);
        openWhatsapp(buildWhatsappQuote(state.draft, calc, state.brand, true));
      } else if (act === 'copy-client-quote') {
        const calc = calculateCost(state.draft, state.printers, state.brand);
        copyText(buildWhatsappQuote(state.draft, calc, state.brand, false), 'Cotización copiada');
      }
    });
  });

  const rateForm = backdrop.querySelector('#rate-form');
  if (rateForm) {
    rateForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = parseFloat(backdrop.querySelector('#quick-ves-rate').value);
      if (Number.isFinite(val) && val >= 0) {
        state.brand.vesRate = val;
        state.brand.vesSource = 'manual';
        state.brand.vesRateUpdatedAt = new Date().toISOString();
        persist(true);
        activeSheet = null;
        render();
        showToast(`Tasa manual: ${val.toFixed(2)}`);
      }
    });
  }

  const spoolForm = backdrop.querySelector('#spool-form');
  if (spoolForm) {
    spoolForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const payload = {
        id: editingCatalogItem?.id || uid('sp'),
        name: backdrop.querySelector('#sp-name').value.trim(),
        type: backdrop.querySelector('#sp-type').value,
        color: backdrop.querySelector('#sp-color').value,
        pricePerKg: parseFloat(backdrop.querySelector('#sp-price').value) || 20,
        spoolGrams: parseFloat(backdrop.querySelector('#sp-grams').value) || 1000,
      };
      const idx = state.filaments.findIndex((s) => s.id === payload.id);
      if (idx >= 0) state.filaments[idx] = payload;
      else state.filaments.push(payload);
      persist(true);
      activeSheet = null;
      render();
      showToast(idx >= 0 ? 'Bobina actualizada' : 'Bobina agregada');
    });
  }

  const printerForm = backdrop.querySelector('#printer-form');
  if (printerForm) {
    printerForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const payload = {
        id: editingCatalogItem?.id || uid('pr'),
        name: backdrop.querySelector('#pr-name').value.trim(),
        watts: parseFloat(backdrop.querySelector('#pr-watts').value) || 150,
        price: parseFloat(backdrop.querySelector('#pr-price').value) || 400,
        lifeHours: parseFloat(backdrop.querySelector('#pr-life').value) || 3000,
        maintenancePerHour: parseFloat(backdrop.querySelector('#pr-maint').value) || 0.08,
      };
      const idx = state.printers.findIndex((p) => p.id === payload.id);
      if (idx >= 0) state.printers[idx] = payload;
      else state.printers.push(payload);
      persist(true);
      activeSheet = null;
      render();
      showToast(idx >= 0 ? 'Impresora actualizada' : 'Impresora agregada');
    });
  }
}

// ---------- Boot ----------
render();
if (state.brand.showVes) {
  fetchLiveRates({ applyActive: true });
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
