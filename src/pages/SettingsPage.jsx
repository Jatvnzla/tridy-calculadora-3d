import { useEffect, useState } from 'react';
import {
  Boxes,
  Check,
  CircleDollarSign,
  ImagePlus,
  LogOut,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Plus,
  Pencil,
  Trash2,
  Package,
  Printer,
} from 'lucide-react';
import { useApp } from '../context/AppProvider.jsx';
import { Button, IconButton } from '../components/ui.jsx';
import { ACCENT_THEMES } from '../js/defaults.js';
import { RATE_SOURCES, currencyForSource, getCurrencyMeta } from '../js/currency.js';
import { convertCatalogAmounts } from '../lib/data.js';
import { formatMoney } from '../js/calculator.js';
import { formatRateTime } from '../lib/format.js';
import { resizeImageToDataUrl } from '../lib/images.js';
import { applyAccentTheme } from '../lib/theme.js';
import defaultLogoUrl from '../assets/logo.webp';

const SOURCE_LABELS = { manual: 'Manual', eur_bcv: 'Euro BCV', usd_bcv: 'Dólar BCV', usd_binance: 'Dólar Binance' };

function num(v, fallback = 0) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

export default function SettingsPage() {
  const {
    brand,
    user,
    member,
    liveRates,
    refreshRates,
    refreshWorkspace,
    updateBrand,
    serviceOptions,
    upsertServiceOption,
    removeServiceOption,
    filaments,
    printers,
    signOut,
    pushToast,
  } = useApp();
  const [form, setForm] = useState({ ...brand });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [rateBusy, setRateBusy] = useState(false);
  const [serviceForm, setServiceForm] = useState({ id: '', kind: 'empaque', name: '', cost: '', active: true });
  const [serviceSaving, setServiceSaving] = useState(false);

  useEffect(() => {
    if (!dirty) setForm({ ...brand });
  }, [brand, dirty]);

  // Vista previa del acento mientras se edita; al descartar o salir vuelve al guardado.
  useEffect(() => {
    applyAccentTheme(form.accentId);
    return () => applyAccentTheme(brand.accentId);
  }, [form.accentId, brand.accentId]);

  function setField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  }

  function setNumField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value === '' ? 0 : num(value, 0) }));
    setDirty(true);
  }

  function formatRate(value) {
    return Number(value || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  async function applySourceRate(source, dataOverride = null) {
    if (source === 'manual') {
      setForm((prev) => ({ ...prev, vesSource: 'manual' }));
      setDirty(true);
      return true;
    }
    let data = dataOverride;
    if (!data) {
      const known = liveRates[source];
      if (known) data = liveRates;
      else data = await refreshRates({ applyActive: false });
    }
    const entry = data && data[source];
    if (entry && Number(entry.rate) > 0) {
      setForm((prev) => ({
        ...prev,
        vesSource: source,
        workingCurrency: currencyForSource(source, prev.workingCurrency || 'EUR'),
        vesRate: Number(entry.rate),
        vesRateUpdatedAt: entry.updatedAt || data.fetchedAt || new Date().toISOString(),
      }));
      setDirty(true);
      return true;
    }
    return false;
  }

  async function handleSourceChange(source) {
    if (source === 'manual') {
      setForm((prev) => ({ ...prev, vesSource: 'manual' }));
      setDirty(true);
      return;
    }
    const ok = await applySourceRate(source);
    if (!ok) pushToast(`No se pudo obtener la tasa ${SOURCE_LABELS[source] || source}. Revisa tu conexión.`, 'error');
  }

  async function handleApplyRateCard(source) {
    const ok = await applySourceRate(source);
    if (!ok) pushToast(`La tasa ${SOURCE_LABELS[source] || source} no está disponible ahora.`, 'error');
  }

  async function handleRefreshRates() {
    setRateBusy(true);
    try {
      const data = await refreshRates({ applyActive: false });
      if (!data?.ok) {
        pushToast('No se pudieron actualizar las tasas en este momento.', 'error');
        return;
      }
      const source = form.vesSource;
      if (source && source !== 'manual') {
        const entry = data[source];
        if (entry && Number(entry.rate) > 0) {
          setForm((prev) => ({
            ...prev,
            vesRate: Number(entry.rate),
            vesRateUpdatedAt: entry.updatedAt || data.fetchedAt || new Date().toISOString(),
          }));
          setDirty(true);
        }
      }
      const parts = [];
      if (data.eur_bcv) parts.push(`Euro BCV ${Number(data.eur_bcv.rate).toFixed(2)}`);
      if (data.usd_bcv) parts.push(`Dólar BCV ${Number(data.usd_bcv.rate).toFixed(2)}`);
      if (data.usd_binance) parts.push(`Dólar Binance ${Number(data.usd_binance.rate).toFixed(2)}`);
      pushToast(parts.length ? `Tasas actualizadas: ${parts.join(' · ')}` : 'Tasas actualizadas');
    } finally {
      setRateBusy(false);
    }
  }

  async function handleLogo(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setLogoBusy(true);
    try {
      const dataUrl = await resizeImageToDataUrl(file, 220, 0.86);
      setField('logoDataUrl', dataUrl);
      pushToast('Logo listo. Pulsa Guardar cambios para aplicarlo.');
    } catch {
      pushToast('No se pudo cargar esa imagen.', 'error');
    } finally {
      setLogoBusy(false);
      event.target.value = '';
    }
  }

  async function handleSave() {
    if (!String(form.name || '').trim()) {
      pushToast('El nombre del negocio no puede estar vacío.', 'error');
      return;
    }
    setSaving(true);
    try {
      const oldCurrency = brand.workingCurrency || 'EUR';
      const newCurrency = form.workingCurrency || 'EUR';
      let nextForm = { ...form };
      if (oldCurrency !== newCurrency) {
        const oldRate = Number(brand.vesRate) || 0;
        const newRate = Math.max(0, num(form.vesRate, 0));
        if (oldRate <= 0 || newRate <= 0) {
          throw new Error('No hay tasas válidas para convertir el catálogo a la nueva moneda.');
        }
        const factor = oldRate / newRate;
        const ok = window.confirm(
          `Vas a cambiar la moneda de trabajo de ${getCurrencyMeta(oldCurrency).name} a ${getCurrencyMeta(newCurrency).name}.\n\n` +
            `Se convertirán automáticamente los precios de filamentos, impresoras, empaques/post-procesos y valores por defecto ` +
            `por un factor de ${factor.toFixed(4)}. Las cotizaciones anteriores no se tocan.\n\n¿Continuar?`
        );
        if (!ok) {
          setSaving(false);
          return;
        }
        await convertCatalogAmounts(factor);
        const moneyKeys = ['defaultElectricityRate', 'defaultLaborRate', 'defaultMinPrice'];
        for (const key of moneyKeys) {
          const val = Number(form[key]);
          if (Number.isFinite(val)) nextForm[key] = Math.round(val * factor * 100) / 100;
        }
      }
      await updateBrand({
        ...nextForm,
        name: String(nextForm.name || '').trim(),
        whatsapp: String(nextForm.whatsapp || '').replace(/[^\d]/g, ''),
        vesRate: Math.max(0, num(nextForm.vesRate, 0)),
      });
      await refreshWorkspace({ silent: true });
      setDirty(false);
      pushToast(oldCurrency !== newCurrency ? 'Moneda convertida y ajustes guardados' : 'Ajustes guardados');
    } catch (err) {
      pushToast(err?.message || 'No se pudieron guardar los ajustes.', 'error');
    } finally {
      setSaving(false);
    }
  }

  function cancelChanges() {
    setForm({ ...brand });
    setDirty(false);
  }

  async function handleSaveService(event) {
    event.preventDefault();
    if (!serviceForm.name.trim()) {
      pushToast('Escribe un nombre para la opción', 'error');
      return;
    }
    setServiceSaving(true);
    try {
      const existing = serviceForm.id ? serviceOptions.find((option) => option.id === serviceForm.id) : null;
      const nextOrder =
        Math.max(
          0,
          ...serviceOptions
            .filter((option) => option.kind === serviceForm.kind)
            .map((option) => Number(option.sortOrder) || 0)
        ) + 10;
      await upsertServiceOption({
        id: serviceForm.id || undefined,
        kind: serviceForm.kind,
        name: serviceForm.name,
        cost: Math.max(0, num(serviceForm.cost, 0)),
        active: serviceForm.active !== false,
        sortOrder: existing ? existing.sortOrder : nextOrder,
      });
      pushToast(serviceForm.id ? 'Opción actualizada' : 'Opción agregada');
      setServiceForm({ id: '', kind: serviceForm.kind, name: '', cost: '', active: true });
    } catch (err) {
      pushToast(err?.message || 'No se pudo guardar la opción', 'error');
    } finally {
      setServiceSaving(false);
    }
  }

  async function handleDeleteService(option) {
    if (!window.confirm(`¿Eliminar "${option.name}"?`)) return;
    try {
      await removeServiceOption(option.id);
      pushToast('Opción eliminada');
      if (serviceForm.id === option.id) setServiceForm({ id: '', kind: option.kind, name: '', cost: '', active: true });
    } catch (err) {
      pushToast(err?.message || 'No se pudo eliminar la opción', 'error');
    }
  }

  const logoSrc = form.logoDataUrl || defaultLogoUrl;
  const workingCurrency = form.workingCurrency || 'EUR';
  const currencyMeta = getCurrencyMeta(workingCurrency);
  const ratesLoading = liveRates.loading || rateBusy;
  const displayName = member?.displayName || user?.email || 'Usuario';

  return (
    <div className={`page page-settings ${dirty ? 'has-save-bar' : ''}`}>
      <header className="page-head">
        <div>
          <span className="eyebrow">Configuración del taller</span>
          <h1>Ajustes</h1>
          <p>Marca, tasas y valores que comparten todos los pedidos.</p>
        </div>
        <Button variant="primary" icon={Save} onClick={handleSave} loading={saving} disabled={!dirty} className="desktop-action">
          Guardar cambios
        </Button>
      </header>

      <div className="settings-stack">
        <section className="card settings-card">
          <header className="card-head card-head-compact">
            <div className="settings-head">
              <span className="settings-icon">
                <Palette size={19} aria-hidden="true" />
              </span>
              <div>
                <h2>Marca del negocio</h2>
                <p>Así se ve tu identidad en la app y en las cotizaciones.</p>
              </div>
            </div>
          </header>

          <div className="brand-preview">
            <img src={logoSrc} alt="Logo actual" className="brand-preview-img" />
            <div>
              <strong>{form.name || 'TRiDY'}</strong>
              <span>{form.tagline || 'Estudio de Impresión 3D'}</span>
            </div>
            <label className="btn btn-secondary btn-sm brand-upload-btn">
              {logoBusy ? 'Procesando…' : <><ImagePlus size={16} aria-hidden="true" /><span>Cambiar logo</span></>}
              <input type="file" accept="image/*" className="sr-only" onChange={handleLogo} disabled={logoBusy} />
            </label>
            {form.logoDataUrl ? (
              <IconButton label="Usar logo base" onClick={() => setField('logoDataUrl', '')}>
                <RotateCcw size={17} />
              </IconButton>
            ) : null}
          </div>

          <div className="form-grid form-grid-2">
            <label className="field">
              <span className="field-label">Nombre del negocio</span>
              <input
                className="input"
                type="text"
                value={form.name || ''}
                onChange={(e) => setField('name', e.target.value)}
                placeholder="Ej. Mi Taller 3D"
              />
            </label>
            <label className="field">
              <span className="field-label">Subtítulo o slogan</span>
              <input
                className="input"
                type="text"
                value={form.tagline || ''}
                onChange={(e) => setField('tagline', e.target.value)}
                placeholder="Ej. Prototipos y regalos personalizados"
              />
            </label>
            <label className="field">
              <span className="field-label">WhatsApp del negocio</span>
              <input
                className="input"
                type="tel"
                value={form.whatsapp || ''}
                onChange={(e) => setField('whatsapp', e.target.value)}
                placeholder="584121234567"
              />
              <span className="field-hint">Con código de país. Se usa para reenviar cotizaciones sin teléfono de cliente.</span>
            </label>
            <label className="field">
              <span className="field-label">Instagram</span>
              <input
                className="input"
                type="text"
                value={form.instagram || ''}
                onChange={(e) => setField('instagram', e.target.value)}
                placeholder="@somostridy"
              />
            </label>
            <div className="field form-span-2">
              <span className="field-label">Color de acento</span>
              <div className="accent-row">
                {ACCENT_THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    type="button"
                    className={`accent-swatch ${form.accentId === theme.id ? 'active' : ''}`}
                    style={{ '--swatch': theme.hex }}
                    onClick={() => setField('accentId', theme.id)}
                    aria-label={theme.name}
                    aria-pressed={form.accentId === theme.id}
                    title={theme.name}
                  >
                    {form.accentId === theme.id ? <Check size={16} aria-hidden="true" /> : null}
                  </button>
                ))}
              </div>
            </div>
            <label className="field form-span-2">
              <span className="field-label">Datos de pago (visibles en la cotización)</span>
              <textarea
                className="textarea"
                rows={5}
                value={form.paymentDetails || ''}
                onChange={(e) => setField('paymentDetails', e.target.value)}
                placeholder={'Pago móvil ...\n\nBinance: ...'}
              />
              <span className="field-hint">Se incluyen tal cual en el mensaje de WhatsApp, después del total.</span>
            </label>
            <label className="field form-span-2">
              <span className="field-label">Nota al pie de la cotización</span>
              <textarea
                className="textarea"
                rows={2}
                value={form.quoteFooter || ''}
                onChange={(e) => setField('quoteFooter', e.target.value)}
              />
            </label>
          </div>
        </section>

        <section className="card settings-card">
          <header className="card-head card-head-compact">
            <div className="settings-head">
              <span className="settings-icon">
                <CircleDollarSign size={19} aria-hidden="true" />
              </span>
              <div>
                <h2>Moneda y tasa de cambio</h2>
                <p>Moneda de trabajo: {currencyMeta.name} ({currencyMeta.symbol}). La tasa elegida se usa para convertir a bolívares en las nuevas cotizaciones.</p>
              </div>
            </div>
            <button type="button" className="mini-link-btn" onClick={handleRefreshRates} disabled={ratesLoading}>
              <RefreshCw size={14} className={ratesLoading ? 'spin' : ''} aria-hidden="true" />
              {ratesLoading ? 'Actualizando…' : 'Actualizar tasas'}
            </button>
          </header>

          <div className="toggle-row">
            <div>
              <strong>Mostrar equivalente en bolívares</strong>
              <span>Aparece en resúmenes y en la cotización del cliente.</span>
            </div>
            <button
              type="button"
              className={`switch ${form.showVes ? 'on' : ''}`}
              role="switch"
              aria-checked={Boolean(form.showVes)}
              aria-label="Mostrar equivalente en bolívares"
              onClick={() => setField('showVes', !form.showVes)}
            >
              <span />
            </button>
          </div>

          <div className="rate-grid">
            {RATE_SOURCES.map((source) => {
              const entry = liveRates[source.id];
              const active = form.vesSource === source.id;
              return (
                <button
                  key={source.id}
                  type="button"
                  className={`rate-card ${active ? 'active' : ''}`}
                  disabled={!entry}
                  onClick={() => handleApplyRateCard(source.id)}
                >
                  <span className="rate-card-title">
                    {source.label}
                    {active ? <span className="rate-active-dot" aria-hidden="true" /> : null}
                  </span>
                  <strong>{entry ? `${form.vesLabel || 'Bs.'} ${formatRate(entry.rate)}` : liveRates.loading ? 'Cargando…' : 'No disponible'}</strong>
                  <small>{entry?.updatedAt ? `${source.hint} · Act. ${formatRateTime(entry.updatedAt)}` : source.hint}</small>
                </button>
              );
            })}
          </div>
          {liveRates.error ? <p className="form-error-inline">{liveRates.error}</p> : null}
          {liveRates.warnings?.length ? <p className="form-hint">{liveRates.warnings.join(' ')}</p> : null}

          <div className="form-grid form-grid-2 rate-fields">
            <label className="field">
              <span className="field-label">Fuente activa</span>
              <select className="select" value={form.vesSource || 'manual'} onChange={(e) => handleSourceChange(e.target.value)}>
                <option value="manual">Manual</option>
                {RATE_SOURCES.map((source) => (
                  <option key={source.id} value={source.id}>{source.label}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Moneda de trabajo</span>
              <select
                className="select"
                value={workingCurrency}
                disabled={(form.vesSource || 'manual') !== 'manual'}
                onChange={(e) => setField('workingCurrency', e.target.value)}
              >
                <option value="EUR">Euro (€)</option>
                <option value="USD">Dólar ($)</option>
              </select>
              <span className="field-hint">
                {(form.vesSource || 'manual') !== 'manual'
                  ? 'La moneda la define la fuente de tasa seleccionada.'
                  : 'En modo manual eliges la moneda de trabajo.'}
              </span>
            </label>
            <label className="field">
              <span className="field-label">Tasa (Bs. por {currencyMeta.symbol}1)</span>
              <input
                className="input"
                type="number"
                min="0"
                step="0.01"
                value={form.vesRate}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, vesRate: e.target.value === '' ? 0 : num(e.target.value, 0), vesSource: 'manual', vesRateUpdatedAt: new Date().toISOString() }));
                  setDirty(true);
                }}
              />
              <span className="field-hint">
                {form.vesRateUpdatedAt ? `Actualizada ${formatRateTime(form.vesRateUpdatedAt)}` : 'Sin actualización registrada'}
              </span>
            </label>
            <label className="field">
              <span className="field-label">Etiqueta de moneda</span>
              <input
                className="input"
                type="text"
                value={form.vesLabel || ''}
                onChange={(e) => setField('vesLabel', e.target.value)}
                placeholder="Bs."
              />
            </label>
          </div>
        </section>

        <section className="card settings-card">
          <header className="card-head card-head-compact">
            <div className="settings-head">
              <span className="settings-icon">
                <SlidersHorizontal size={19} aria-hidden="true" />
              </span>
              <div>
                <h2>Costos del taller</h2>
                <p>
                  Se aplican a los productos nuevos y cada vez que editas un producto. Los pedidos ya guardados conservan
                  su cálculo.
                </p>
              </div>
            </div>
          </header>
          <div className="form-grid form-grid-3">
            <label className="field">
              <span className="field-label">Electricidad</span>
              <span className="input-suffix-wrap">
                <input className="input" type="number" min="0" step="0.01" value={form.defaultElectricityRate} onChange={(e) => setNumField('defaultElectricityRate', e.target.value)} />
                <span className="input-suffix">{currencyMeta.symbol}/kWh</span>
              </span>
            </label>
            <label className="field">
              <span className="field-label">Mano de obra</span>
              <span className="input-suffix-wrap">
                <input className="input" type="number" min="0" step="0.5" value={form.defaultLaborRate} onChange={(e) => setNumField('defaultLaborRate', e.target.value)} />
                <span className="input-suffix">{currencyMeta.symbol}/h</span>
              </span>
            </label>
            <label className="field">
              <span className="field-label">Reserva por fallo</span>
              <span className="input-suffix-wrap">
                <input className="input" type="number" min="0" max="80" step="1" value={form.defaultFailurePct} onChange={(e) => setNumField('defaultFailurePct', e.target.value)} />
                <span className="input-suffix">%</span>
              </span>
            </label>
            <label className="field">
              <span className="field-label">Ganancia base</span>
              <span className="input-suffix-wrap">
                <input className="input" type="number" min="0" step="5" value={form.defaultMarkupPct} onChange={(e) => setNumField('defaultMarkupPct', e.target.value)} />
                <span className="input-suffix">%</span>
              </span>
            </label>
            <label className="field">
              <span className="field-label">Modo de ganancia</span>
              <select className="select" value={form.defaultPricingMode || 'markup'} onChange={(e) => setField('defaultPricingMode', e.target.value)}>
                <option value="markup">Markup sobre costo</option>
                <option value="margin">Margen sobre venta</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">Redondeo</span>
              <select className="select" value={form.defaultRounding || '0.5'} onChange={(e) => setField('defaultRounding', e.target.value)}>
                <option value="none">Exacto</option>
                <option value="0.5">{currencyMeta.symbol}0.50</option>
                <option value="1">{currencyMeta.symbol}1</option>
                <option value="5">{currencyMeta.symbol}5</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">Precio mínimo</span>
              <span className="input-prefix-wrap">
                <span className="input-prefix">{currencyMeta.symbol}</span>
                <input className="input" type="number" min="0" step="0.5" value={form.defaultMinPrice} onChange={(e) => setNumField('defaultMinPrice', e.target.value)} />
              </span>
            </label>
            <label className="field">
              <span className="field-label">Purga / soportes</span>
              <span className="input-suffix-wrap">
                <input className="input" type="number" min="0" step="0.5" value={form.defaultPurgeGrams} onChange={(e) => setNumField('defaultPurgeGrams', e.target.value)} />
                <span className="input-suffix">g</span>
              </span>
            </label>
            <label className="field">
              <span className="field-label">Tiempo activo</span>
              <span className="input-suffix-wrap">
                <input className="input" type="number" min="0" step="5" value={form.defaultPrepMinutes} onChange={(e) => setNumField('defaultPrepMinutes', e.target.value)} />
                <span className="input-suffix">min</span>
              </span>
            </label>
          </div>
        </section>


        <section className="card settings-card">
          <header className="card-head card-head-compact">
            <div className="settings-head">
              <span className="settings-icon">
                <ShieldCheck size={19} aria-hidden="true" />
              </span>
              <div>
                <h2>Portal público de clientes</h2>
                <p>El cliente solo ve el precio final estimado; el margen y los costos internos quedan ocultos.</p>
              </div>
            </div>
          </header>
          <div className="form-grid form-grid-2">
            <label className="field">
              <span className="field-label">Margen público oculto (% sobre venta)</span>
              <span className="input-suffix-wrap">
                <input
                  className="input"
                  type="number"
                  min="0"
                  max="95"
                  step="1"
                  value={form.publicMarginPct ?? 40}
                  onChange={(e) => setNumField('publicMarginPct', Math.min(95, Math.max(0, num(e.target.value, 0))))}
                />
                <span className="input-suffix">%</span>
              </span>
              <span className="field-hint">Ejemplo: 40% de margen sobre venta = precio = costo ÷ 0.60. El cliente nunca ve este porcentaje.</span>
            </label>
            <div className="field">
              <span className="field-label">Enlace del portal</span>
              <code className="portal-link-preview">{`${window.location.origin}/cliente`}</code>
              <span className="field-hint">Compártelo con tus clientes. No necesitan cuenta: solo su nombre y WhatsApp.</span>
            </div>
            <label className="field form-span-2">
              <span className="field-label">Aviso visible para el cliente</span>
              <textarea
                className="textarea"
                rows={2}
                value={form.publicDisclaimer || ''}
                onChange={(e) => setField('publicDisclaimer', e.target.value)}
              />
              <span className="field-hint">Se muestra debajo del precio estimado en el portal y en el seguimiento.</span>
            </label>
          </div>
        </section>

        <section className="card settings-card">
          <header className="card-head card-head-compact">
            <div className="settings-head">
              <span className="settings-icon">
                <Package size={19} aria-hidden="true" />
              </span>
              <div>
                <h2>Empaques y post-procesos</h2>
                <p>Opciones reutilizables con su costo en {currencyMeta.name}. Se eligen al cotizar internamente.</p>
              </div>
            </div>
          </header>
          <div className="service-grid">
            {[{ id: 'empaque', title: 'Empaques / extras' }, { id: 'postproceso', title: 'Post-procesos / acabados' }].map((group) => {
              const list = serviceOptions.filter((o) => o.kind === group.id);
              return (
                <div key={group.id} className="service-column">
                  <h3>{group.title}</h3>
                  {list.length === 0 ? (
                    <p className="field-hint">Aún no hay opciones en esta lista.</p>
                  ) : (
                    list.map((opt) => (
                      <div key={opt.id} className="service-row">
                        <span>
                          <strong>{opt.name}</strong>
                          <small>
                            {opt.active === false ? 'No disponible · ' : ''}
                            {formatMoney(opt.cost, workingCurrency)}
                          </small>
                        </span>
                        <div>
                          <IconButton label={`Editar ${opt.name}`} onClick={() => setServiceForm({ id: opt.id, kind: opt.kind, name: opt.name, cost: opt.cost, active: opt.active })}>
                            <Pencil size={15} />
                          </IconButton>
                          <IconButton label={`Eliminar ${opt.name}`} variant="danger" onClick={() => handleDeleteService(opt)}>
                            <Trash2 size={15} />
                          </IconButton>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>
          <form className="service-form" onSubmit={handleSaveService}>
            <select className="select" value={serviceForm.kind} onChange={(e) => setServiceForm((prev) => ({ ...prev, kind: e.target.value }))} aria-label="Tipo de opción">
              <option value="empaque">Empaque / extra</option>
              <option value="postproceso">Post-proceso / acabado</option>
            </select>
            <input className="input" type="text" placeholder="Nombre (ej. Caja regalo)" value={serviceForm.name} onChange={(e) => setServiceForm((prev) => ({ ...prev, name: e.target.value }))} aria-label="Nombre de la opción" />
            <span className="input-prefix-wrap service-cost-input">
              <span className="input-prefix">{currencyMeta.symbol}</span>
              <input className="input" type="number" min="0" step="0.01" placeholder="Costo" value={serviceForm.cost} onChange={(e) => setServiceForm((prev) => ({ ...prev, cost: e.target.value }))} aria-label="Costo de la opción" />
            </span>
            <label className="checkbox-field service-active-field" htmlFor="service-active">
              <input
                id="service-active"
                type="checkbox"
                checked={serviceForm.active !== false}
                onChange={(e) => setServiceForm((prev) => ({ ...prev, active: e.target.checked }))}
              />
              <span>Disponible al cotizar</span>
            </label>
            <Button type="submit" variant="primary" size="sm" icon={Plus} loading={serviceSaving}>
              {serviceForm.id ? 'Guardar' : 'Agregar'}
            </Button>
            {serviceForm.id ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setServiceForm({ id: '', kind: serviceForm.kind, name: '', cost: '', active: true })}>
                Cancelar
              </Button>
            ) : null}
          </form>
        </section>

        <section className="card settings-card">
          <header className="card-head card-head-compact">
            <div className="settings-head">
              <span className="settings-icon">
                <Boxes size={19} aria-hidden="true" />
              </span>
              <div>
                <h2>Impresoras y filamentos</h2>
                <p>
                  El catálogo con el que se calculan las cotizaciones. Los filamentos marcados como visibles son los que
                  puede elegir un cliente en el portal.
                </p>
              </div>
            </div>
          </header>
          <div className="settings-catalog-summary">
            <div className="settings-catalog-stat">
              <span>
                <Printer size={16} aria-hidden="true" />
              </span>
              <strong>{printers.length}</strong>
              <small>{printers.length === 1 ? 'Impresora' : 'Impresoras'}</small>
            </div>
            <div className="settings-catalog-stat">
              <span>
                <Boxes size={16} aria-hidden="true" />
              </span>
              <strong>{filaments.length}</strong>
              <small>{filaments.length === 1 ? 'Filamento' : 'Filamentos'}</small>
            </div>
            <div className="settings-catalog-stat">
              <span className="is-public">
                <Check size={16} aria-hidden="true" />
              </span>
              <strong>{filaments.filter((filament) => filament.publicVisible !== false).length}</strong>
              <small>Visibles en el portal</small>
            </div>
            <a
              className="btn btn-secondary btn-sm"
              href="#/catalogo"
              onClick={(event) => {
                if (dirty && !window.confirm('Tienes cambios sin guardar en Ajustes. ¿Quieres salir sin guardarlos?')) {
                  event.preventDefault();
                }
              }}
            >
              <Boxes size={16} aria-hidden="true" />
              <span>Administrar catálogo</span>
            </a>
          </div>
        </section>

        <section className="card settings-card account-card">
          <div className="account-copy">
            <span className="settings-icon">
              <ShieldCheck size={19} aria-hidden="true" />
            </span>
            <div>
              <h2>Cuenta y acceso</h2>
              <p>
                Sesión iniciada como <strong>{user?.email}</strong>
                {member?.displayName ? ` · ${displayName}` : ''}. Los datos se comparten entre los miembros autorizados del taller.
              </p>
            </div>
          </div>
          <Button variant="secondary" icon={LogOut} onClick={signOut}>
            Cerrar sesión
          </Button>
        </section>
      </div>

      {dirty ? (
        <div className="save-bar">
          <div className="save-bar-copy">
            <small>Cambios sin guardar</small>
            <strong>Ajustes del taller</strong>
          </div>
          <div className="save-bar-actions">
            <Button variant="ghost" onClick={cancelChanges} disabled={saving}>
              Descartar
            </Button>
            <Button variant="primary" icon={Save} onClick={handleSave} loading={saving}>
              Guardar cambios
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
