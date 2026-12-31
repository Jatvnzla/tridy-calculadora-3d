import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Weight,
} from 'lucide-react';
import ClientShell from '../components/ClientShell.jsx';
import ModelThumb from '../components/ModelThumb.jsx';
import PortalLiveEstimate from '../components/PortalLiveEstimate.jsx';
import { Button, IconButton } from '../components/ui.jsx';
import { formatDuration, formatMoney, formatVes } from '../js/calculator.js';
import { copyToClipboard, safeExternalUrl, whatsappPhone } from '../lib/browser.js';
import {
  analyzeModelLink,
  createPublicQuoteRequestMulti,
  estimatePublicQuoteRequestMulti,
  fetchPortalConfig,
} from '../lib/publicPortal.js';
import {
  MAX_MODEL_COLORS,
  MAX_PORTAL_MODELS,
  MAX_PORTAL_QUANTITY,
  PORTAL_CONTACT_STORAGE_KEY,
  addColorLine,
  buildInitialLines,
  clearPortalCovers,
  buildPublicItems,
  changeColorLineMaterial,
  colorName,
  linesGramsTotal,
  makePortalId,
  materialForLine,
  materialName,
  modelGramsForUnit,
  removeColorLine,
  rememberPortalCovers,
  selectedProfile,
  validatePortalModels,
} from '../lib/portalWizard.js';

const STEPS = [
  { id: 1, label: 'Datos' },
  { id: 2, label: 'Modelos' },
  { id: 3, label: 'Materiales' },
  { id: 4, label: 'Resumen' },
];

function readStoredContact() {
  try {
    const raw = window.localStorage.getItem(PORTAL_CONTACT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (!parsed.name && !parsed.phone) return null;
    return { name: String(parsed.name || ''), phone: String(parsed.phone || '') };
  } catch {
    return null;
  }
}

function saveStoredContact(contact) {
  try {
    window.localStorage.setItem(PORTAL_CONTACT_STORAGE_KEY, JSON.stringify({ name: contact.name, phone: contact.phone }));
  } catch {
    // El navegador puede bloquear el almacenamiento local; el cotizador sigue funcionando.
  }
}

function clearStoredContact() {
  try {
    window.localStorage.removeItem(PORTAL_CONTACT_STORAGE_KEY);
  } catch {
    // Ignorar almacenamiento no disponible.
  }
}

function modelCoverUrl(model) {
  if (!model) return '';
  return safeExternalUrl(selectedProfile(model)?.cover || model.coverUrl || '');
}

function ModelEstimate({ estimate, model, updating }) {
  const item = estimate?.items?.find((entry) => entry.model_url === model.url);
  if (!item && !updating) return null;
  return (
    <div className={`client-model-estimate${updating ? ' is-updating' : ''}`}>
      <span className="client-model-estimate-label">
        <Sparkles size={14} aria-hidden="true" />
        {updating ? 'Actualizando estimado…' : 'Estimado del modelo'}
      </span>
      {item ? (
        <>
          <strong>{formatMoney(item.estimated_total, estimate.currency)}</strong>
          {Number(item.quantity) > 1 ? (
            <small>
              {formatMoney(item.estimated_unit_price, estimate.currency)} c/u × {item.quantity}
            </small>
          ) : null}
        </>
      ) : (
        <span className="client-model-estimate-wait">
          <RefreshCw size={13} className="spin" aria-hidden="true" /> Calculando…
        </span>
      )}
    </div>
  );
}

function contactErrorMessage(contact) {
  if (String(contact.name || '').trim().length < 2) {
    return 'Escribe tu nombre para que sepamos con quién hablar.';
  }
  if (whatsappPhone(contact.phone).length < 7) {
    return 'Escribe un número de WhatsApp válido.';
  }
  return '';
}

function comparableUrl(value) {
  const safe = safeExternalUrl(value);
  return safe ? safe.replace(/\/+$/, '') : String(value || '').trim();
}

function trackingAddress(token) {
  return `${window.location.origin}/cliente/estado/${token}`;
}

function messageMaterialLabel(name = '', type = '') {
  const cleanName = String(name || '').trim();
  const cleanType = String(type || '').trim();
  if (!cleanType || cleanName.toUpperCase() === cleanType.toUpperCase()) return cleanName || cleanType || 'Material';
  return cleanName ? `${cleanName} (${cleanType})` : cleanType;
}

function requestItemsFromResult(result) {
  if (Array.isArray(result?.items) && result.items.length) return result.items;
  return [
    {
      model_url: '',
      model_title: result?.model_title || 'Modelo sin título',
      profile_name: '',
      quantity: Number(result?.quantity) || 1,
      grams: 0,
      estimated_total: Number(result?.estimated_total) || 0,
      lines: [
        {
          material_name: result?.material_name || '',
          material_type: result?.material_type || '',
          material_color: result?.material_color || '#10B981',
          grams: 0,
        },
      ],
    },
  ];
}

function buildClientWhatsapp(result, contact, trackingUrl, vesLabel = 'Bs.') {
  const currency = result.currency || 'EUR';
  const money = (value) => formatMoney(value, currency);
  const items = requestItemsFromResult(result);
  const vesLine =
    Number(result.ves_rate) > 0
      ? ` (aprox. ${formatVes(result.estimated_total_ves, vesLabel)})`
      : '';
  const lines = [
    `Hola, soy ${contact.name.trim()}.`,
    'Quiero cotizar estos modelos:',
    '',
  ];

  items.forEach((item, index) => {
    const quantity = Math.max(1, Number(item.quantity) || 1);
    lines.push(`${index + 1}. *${item.model_title || 'Modelo sin título'}* ×${quantity}`);
    if (item.model_url) lines.push(`   Enlace: ${item.model_url}`);
    if (item.profile_name) lines.push(`   Perfil: ${item.profile_name}`);
    (item.lines || []).forEach((line) => {
      lines.push(
        `   • ${messageMaterialLabel(line.material_name, line.material_type)} (${colorName(
          line.material_color
        )}), ${Number(line.grams || 0).toFixed(1)} g/u`
      );
    });
    lines.push(`   Subtotal estimado: ${money(item.estimated_total)}`);
    lines.push('');
  });

  lines.push(`Total estimado: *${money(result.estimated_total)}*${vesLine}`);
  lines.push(`Referencia: *${result.reference}*`);
  lines.push('');
  lines.push(
    'Entiendo que es un precio base estimado y que puede subir o bajar después de revisar los modelos y acordar el precio final.'
  );
  if (trackingUrl) lines.push(`Seguimiento de mi solicitud: ${trackingUrl}`);
  return lines.join('\n');
}

function WizardProgress({ step }) {
  return (
    <ol className="client-wizard-progress" aria-label="Pasos de la cotización">
      {STEPS.map((item) => {
        const state = item.id < step ? 'done' : item.id === step ? 'active' : '';
        return (
          <li
            key={item.id}
            className={`client-progress-step ${state}`}
            aria-current={item.id === step ? 'step' : undefined}
          >
            <span className="client-progress-num" aria-hidden="true">
              {state === 'done' ? <Check size={13} /> : item.id}
            </span>
            <span className="client-progress-label">{item.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function FormError({ message }) {
  if (!message) return null;
  return (
    <p className="form-error" role="alert">
      <AlertTriangle size={17} aria-hidden="true" /> <span>{message}</span>
    </p>
  );
}

function ContactFields({ contact, onChange, autoFocus = false }) {
  return (
    <div className="client-form-grid">
      <label className="field" htmlFor="client-name">
        <span className="field-label">Nombre</span>
        <input
          id="client-name"
          className="input"
          type="text"
          autoComplete="name"
          placeholder="Nombre y apellido"
          value={contact.name}
          onChange={(event) => onChange('name', event.target.value)}
          required
          maxLength={120}
          autoFocus={autoFocus}
        />
      </label>
      <label className="field" htmlFor="client-phone">
        <span className="field-label">WhatsApp</span>
        <input
          id="client-phone"
          className="input"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0412 123 4567"
          value={contact.phone}
          onChange={(event) => onChange('phone', event.target.value)}
          required
          maxLength={25}
        />
      </label>
    </div>
  );
}

function ModelMaterialLines({ model, materials, onAddColor, onRemoveColor, onColorMaterial }) {
  const maxColors = Math.min(MAX_MODEL_COLORS, materials.length);
  return (
    <>
      <div className="client-color-lines">
        {model.lines.map((line, index) => {
          const material = materialForLine(materials, line) || materials[0];
          const inputId = `color-${model.id}-${line.id}`;
          return (
            <div className="client-color-line" key={line.id}>
              <span
                className="client-color-line-swatch"
                style={{ background: material?.color || '#10B981' }}
                aria-hidden="true"
              />
              <div className="client-color-line-body">
                <label htmlFor={inputId}>Color {index + 1}</label>
                <select
                  id={inputId}
                  className="select"
                  value={line.filamentId}
                  onChange={(event) => onColorMaterial(index, event.target.value)}
                  aria-label={`Material para color ${index + 1} de ${model.title}`}
                >
                  {materials.map((option) => (
                    <option key={option.id} value={option.id}>
                      {colorName(option.color)} · {option.name}
                    </option>
                  ))}
                </select>
                <small>
                  {material?.type || 'Material'} · {Number(line.grams || 0).toFixed(1)} g/u
                </small>
              </div>
              {model.lines.length > 1 ? (
                <IconButton
                  label={`Quitar color ${index + 1} de ${model.title}`}
                  variant="danger"
                  onClick={() => onRemoveColor(index)}
                >
                  <Trash2 size={15} />
                </IconButton>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="client-color-actions">
        <button
          type="button"
          className="client-add-color"
          onClick={onAddColor}
          disabled={model.lines.length >= maxColors}
        >
          <Plus size={15} aria-hidden="true" /> Agregar otro color
        </button>
        <span>
          {model.lines.length} de {maxColors} colores
        </span>
      </div>
      {model.lines.length > 1 ? (
        <p className="client-color-hint">
          Los gramos se reparten automáticamente entre los colores elegidos. El equipo puede ajustar el reparto al
          revisar tu solicitud.
        </p>
      ) : null}
    </>
  );
}

export default function ClientPortalPage() {
  const [config, setConfig] = useState(null);
  const [status, setStatus] = useState('loading');
  const [loadError, setLoadError] = useState('');
  const [step, setStep] = useState(1);
  const [contact, setContact] = useState({ name: '', phone: '' });
  const [contactReady, setContactReady] = useState(false);
  const [hasStoredContact, setHasStoredContact] = useState(false);
  const [models, setModels] = useState([]);
  const [linkInput, setLinkInput] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const [contactReturnStep, setContactReturnStep] = useState(null);
  const [liveEstimate, setLiveEstimate] = useState(null);
  const [liveEstimateStatus, setLiveEstimateStatus] = useState('idle');
  const [liveEstimateError, setLiveEstimateError] = useState('');
  const [liveEstimateAttempt, setLiveEstimateAttempt] = useState(0);

  const materials = useMemo(() => config?.materials || [], [config]);
  const businessName = config?.business?.name || 'TRiDY';

  async function loadConfig() {
    setStatus('loading');
    setLoadError('');
    try {
      const data = await fetchPortalConfig();
      if (!data) throw new Error('El portal todavía no tiene configuración.');
      setConfig(data);
      setStatus('ready');
    } catch (err) {
      setLoadError(err?.message || 'No se pudo cargar el portal.');
      setStatus('error');
    }
  }

  useEffect(() => {
    loadConfig();
  }, []);

  useEffect(() => {
    const stored = readStoredContact();
    if (stored) {
      setContact(stored);
      setHasStoredContact(true);
    }
    setContactReady(true);
  }, []);

  useEffect(() => {
    if (!contactReady) return;
    if (String(contact.name || '').trim() || String(contact.phone || '').trim()) {
      saveStoredContact(contact);
      setHasStoredContact(true);
    } else {
      clearStoredContact();
      setHasStoredContact(false);
    }
  }, [contact, contactReady]);

  useEffect(() => {
    document.title = result
      ? `Solicitud ${result.reference} · ${result.business_name || businessName}`
      : `Cotiza tu impresión 3D · ${businessName}`;
  }, [result, businessName]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [step, result]);

  useEffect(() => {
    if (!models.length) {
      setLiveEstimate(null);
      setLiveEstimateStatus('idle');
      setLiveEstimateError('');
      return undefined;
    }
    let cancelled = false;
    setLiveEstimateStatus('loading');
    setLiveEstimateError('');
    const timer = setTimeout(async () => {
      try {
        const data = await estimatePublicQuoteRequestMulti({ items: buildPublicItems(models) });
        if (cancelled) return;
        setLiveEstimate(data);
        setLiveEstimateStatus('ready');
      } catch (err) {
        if (cancelled) return;
        setLiveEstimateError(err?.message || 'No se pudo actualizar el estimado en vivo.');
        setLiveEstimateStatus('error');
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [models, liveEstimateAttempt]);

  function changeContact(field, value) {
    setContact((prev) => ({ ...prev, [field]: value }));
    setError('');
  }

  function forgetContact() {
    clearStoredContact();
    clearPortalCovers();
    setContact({ name: '', phone: '' });
    setHasStoredContact(false);
    setError('');
  }

  function handleContactSubmit(event) {
    event.preventDefault();
    const message = contactErrorMessage(contact);
    if (message) {
      setError(message);
      return;
    }
    setError('');
    setStep(contactReturnStep || 2);
    setContactReturnStep(null);
  }

  function handleGoBack() {
    setError('');
    setStep((current) => Math.max(1, current - 1));
  }

  async function handleAddModel(event) {
    event.preventDefault();
    setError('');
    if (models.length >= MAX_PORTAL_MODELS) {
      setError(`Puedes cotizar hasta ${MAX_PORTAL_MODELS} modelos por solicitud.`);
      return;
    }
    if (!materials.length) {
      setError('No hay materiales habilitados en el portal en este momento. Escríbenos por WhatsApp.');
      return;
    }
    const cleanUrl = safeExternalUrl(linkInput.trim());
    if (!cleanUrl) {
      setError('Pega un enlace válido de MakerWorld o Printables (debe empezar por https://).');
      return;
    }
    if (models.some((model) => comparableUrl(model.url) === comparableUrl(cleanUrl))) {
      setError('Este modelo ya está en la lista. Puedes cambiar su cantidad en la tarjeta de abajo.');
      return;
    }
    setAnalyzing(true);
    try {
      const data = await analyzeModelLink(cleanUrl);
      const preferred =
        data.profiles.find((profile) => Number(profile.id) === Number(data.selectedProfileId)) ||
        data.profiles[0];
      const newModel = {
        id: makePortalId('model'),
        url: data.url || cleanUrl,
        title: data.title || 'Modelo sin título',
        coverUrl: safeExternalUrl(data.coverUrl || preferred.cover || ''),
        profiles: data.profiles,
        selectedProfileId: preferred.id,
        quantity: 1,
        lines: buildInitialLines(preferred, Number(preferred.grams) || 0, materials),
      };
      setModels((prev) => [...prev, newModel]);
      setLinkInput('');
    } catch (err) {
      setError(err?.message || 'No se pudo analizar el enlace. Prueba con otro o escríbenos por WhatsApp.');
    } finally {
      setAnalyzing(false);
    }
  }

  function removeModel(id) {
    setError('');
    setModels((prev) => prev.filter((model) => model.id !== id));
  }

  function updateModel(id, updater) {
    setError('');
    setModels((prev) => prev.map((model) => (model.id === id ? updater(model) : model)));
  }

  function handleProfileChange(id, profileId) {
    updateModel(id, (model) => {
      const profile = model.profiles.find((entry) => String(entry.id) === String(profileId));
      if (!profile) return model;
      return {
        ...model,
        selectedProfileId: profile.id,
        lines: buildInitialLines(profile, Number(profile.grams) || 0, materials),
      };
    });
  }

  function handleQuantity(id, nextQuantity) {
    const numeric = Number(nextQuantity);
    const quantity = Math.min(
      MAX_PORTAL_QUANTITY,
      Math.max(1, Number.isFinite(numeric) ? Math.round(numeric) : 1)
    );
    updateModel(id, (model) => ({ ...model, quantity }));
  }

  function handleAddColor(id) {
    updateModel(id, (model) => ({
      ...model,
      lines: addColorLine(model.lines, modelGramsForUnit(model), materials),
    }));
  }

  function handleRemoveColor(id, index) {
    updateModel(id, (model) => ({
      ...model,
      lines: removeColorLine(model.lines, modelGramsForUnit(model), index),
    }));
  }

  function handleColorMaterial(id, index, filamentId) {
    updateModel(id, (model) => ({
      ...model,
      lines: changeColorLineMaterial(model.lines, index, filamentId),
    }));
  }

  function continueToMaterials() {
    const message = validatePortalModels(models, materials, { materialsStep: false });
    if (message) {
      setError(message);
      return;
    }
    if (!materials.length) {
      setError('No hay materiales habilitados en el portal en este momento. Escríbenos por WhatsApp.');
      return;
    }
    setError('');
    setStep(3);
  }

  function continueToReview() {
    const message = validatePortalModels(models, materials, { materialsStep: true });
    if (message) {
      setError(message);
      return;
    }
    setError('');
    setStep(4);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    const contactProblem = contactErrorMessage(contact);
    if (contactProblem) {
      setError(contactProblem);
      setStep(1);
      return;
    }
    const modelProblem = validatePortalModels(models, materials, { materialsStep: true });
    if (modelProblem) {
      setError(modelProblem);
      return;
    }
    setSubmitting(true);
    try {
      const data = await createPublicQuoteRequestMulti({
        clientName: String(contact.name || '').trim(),
        clientPhone: String(contact.phone || '').trim(),
        items: buildPublicItems(models),
      });
      rememberPortalCovers(data.public_token, models.map(modelCoverUrl));
      setResult(data);
    } catch (err) {
      setError(err?.message || 'No se pudo calcular el estimado. Inténtalo de nuevo.');
    } finally {
      setSubmitting(false);
    }
  }

  function startAnother() {
    setResult(null);
    setModels([]);
    setLinkInput('');
    setError('');
    setCopied(false);
    setContactReturnStep(null);
    setStep(2);
  }

  async function copyTracking() {
    if (!result) return;
    const ok = await copyToClipboard(trackingAddress(result.public_token));
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  }

  if (status === 'loading') {
    return (
      <ClientShell>
        <section className="client-state-card">
          <span className="client-state-icon is-loading">
            <RefreshCw size={22} className="spin" aria-hidden="true" />
          </span>
          <h1>Preparando el portal…</h1>
          <p>Estamos cargando los materiales disponibles y la configuración del taller.</p>
        </section>
      </ClientShell>
    );
  }

  if (status === 'error') {
    return (
      <ClientShell>
        <section className="client-state-card">
          <span className="client-state-icon is-error">
            <AlertTriangle size={23} aria-hidden="true" />
          </span>
          <h1>No pudimos abrir el portal</h1>
          <p>{loadError}</p>
          <Button variant="secondary" icon={RefreshCw} onClick={loadConfig}>
            Reintentar
          </Button>
        </section>
      </ClientShell>
    );
  }

  if (result) {
    const resultItems = requestItemsFromResult(result);
    const totalUnits =
      Number(result.total_units) ||
      resultItems.reduce((sum, item) => sum + Math.max(1, Number(item.quantity) || 1), 0);
    const waNumber = whatsappPhone(result.whatsapp || config?.business?.whatsapp || '');
    const trackingUrl = trackingAddress(result.public_token);
    const message = buildClientWhatsapp(result, contact, trackingUrl, config?.vesLabel);
    const waHref = `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
    const showVes = config?.showVes !== false && Number(result.ves_rate) > 0;
    return (
      <ClientShell config={config} compact>
        <div className="client-result-layout">
          <section className="client-result-card">
            <span className="client-success-mark">
              <CheckCircle2 size={30} aria-hidden="true" />
            </span>
            <span className="client-eyebrow">Solicitud {result.reference}</span>
            <h1>Tu estimado está listo</h1>
            <p className="client-result-lead">
              Guardamos tu solicitud con {resultItems.length} {resultItems.length === 1 ? 'modelo' : 'modelos'} para
              que el equipo la revise. Envíala por WhatsApp para que la reciba y te confirme el precio final.
            </p>

            <div className="client-estimate-box">
              <span className="client-estimate-label">Precio base estimado</span>
              <strong>{formatMoney(result.estimated_total, result.currency)}</strong>
              <small>
                {resultItems.length} {resultItems.length === 1 ? 'modelo' : 'modelos'} · {totalUnits}{' '}
                {totalUnits === 1 ? 'unidad' : 'unidades'}
              </small>
              {showVes ? (
                <span className="client-estimate-ves">
                  Aprox. {formatVes(result.estimated_total_ves, config?.vesLabel || 'Bs.')} a tasa{' '}
                  {Number(result.ves_rate).toFixed(2)}
                </span>
              ) : null}
            </div>

            <div className="client-disclaimer" role="note">
              <ShieldCheck size={18} aria-hidden="true" />
              <p>{result.disclaimer || config?.disclaimer}</p>
            </div>

            <div className="client-result-models">
              {resultItems.map((item, index) => (
                <article className="client-result-model" key={`${result.reference}-${index}`}>
                  <div className="client-result-model-head">
                    <div className="client-result-model-identity">
                      <ModelThumb
                        src={item.cover_url || modelCoverUrl(models[index])}
                        alt={`Miniatura de ${item.model_title || 'el modelo'}`}
                        className="client-result-model-thumb"
                      />
                      <div>
                        <h3>{item.model_title || 'Modelo sin título'}</h3>
                        <small>
                          {item.quantity} {Number(item.quantity) === 1 ? 'unidad' : 'unidades'}
                          {item.profile_name ? ` · ${item.profile_name}` : ''}
                        </small>
                      </div>
                    </div>
                    <strong>{formatMoney(item.estimated_total, result.currency)}</strong>
                  </div>
                  <div className="client-result-model-lines">
                    {(item.lines || []).map((line, lineIndex) => (
                      <span className="client-result-model-line" key={`${result.reference}-${index}-${lineIndex}`}>
                        <span
                          className="client-color-dot"
                          style={{ background: line.material_color || '#10B981' }}
                        />
                        {messageMaterialLabel(line.material_name, line.material_type)}
                        <small>
                          {colorName(line.material_color)} · {Number(line.grams || 0).toFixed(1)} g/u
                        </small>
                      </span>
                    ))}
                  </div>
                </article>
              ))}
            </div>

            <div className="client-result-actions">
              <a
                className="btn btn-primary btn-lg btn-full"
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle size={19} aria-hidden="true" />
                <span>Enviar mi solicitud por WhatsApp</span>
              </a>
              <button type="button" className="btn btn-secondary btn-full" onClick={copyTracking}>
                {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
                <span>{copied ? 'Enlace copiado' : 'Copiar enlace de seguimiento'}</span>
              </button>
              <a className="btn btn-ghost btn-full" href={`/cliente/estado/${result.public_token}`}>
                <ExternalLink size={18} aria-hidden="true" />
                <span>Ver el estado de mi solicitud</span>
              </a>
            </div>
            <p className="client-private-note">
              Guarda tu enlace de seguimiento. Es privado y te permite consultar el estado sin crear una cuenta.
            </p>
            <button type="button" className="client-text-button" onClick={startAnother}>
              Cotizar otros modelos <ArrowRight size={15} aria-hidden="true" />
            </button>
          </section>

          <aside className="client-result-aside">
            <div className="client-next-card">
              <span className="client-next-icon">
                <Sparkles size={19} aria-hidden="true" />
              </span>
              <h2>¿Qué pasa ahora?</h2>
              <ol className="client-steps">
                <li>
                  <span>1</span>
                  <div>
                    <strong>Envía el resumen</strong>
                    <small>Se abrirá WhatsApp con todos los datos listos para enviar.</small>
                  </div>
                </li>
                <li>
                  <span>2</span>
                  <div>
                    <strong>Revisamos cada modelo</strong>
                    <small>Comprobamos materiales, colores, tiempo y resultado real de impresión.</small>
                  </div>
                </li>
                <li>
                  <span>3</span>
                  <div>
                    <strong>Acordamos el precio final</strong>
                    <small>Te contactamos por WhatsApp antes de producir. Sin pagos en línea.</small>
                  </div>
                </li>
              </ol>
            </div>
            <div className="client-color-note">
              <p>Los tonos de los filamentos pueden variar ligeramente según el lote de producción.</p>
            </div>
          </aside>
        </div>
      </ClientShell>
    );
  }

  return (
    <ClientShell config={config} compact>
      <div className="client-wizard">
        <header className="client-wizard-head">
          <span className="client-eyebrow">
            <Sparkles size={15} aria-hidden="true" /> Cotizador paso a paso
          </span>
          <h1>Cotiza tu impresión 3D</h1>
          <p>Un paso a la vez. Sin cuentas y sin pagos en línea.</p>
        </header>

        <WizardProgress step={step} />

        <section className={`client-wizard-card client-wizard-step step-${step}`} key={step}>
          {step === 1 ? (
            <>
              <div className="client-step-intro">
                <span className="client-step-kicker">Paso 1 de 4</span>
                <h2>Empecemos por tus datos</h2>
                <p>Solo los usamos para contactarte por WhatsApp sobre esta solicitud.</p>
              </div>
              <form className="client-form" onSubmit={handleContactSubmit}>
                <ContactFields contact={contact} onChange={changeContact} autoFocus />
                <div className="client-cache-note">
                  <ShieldCheck size={17} aria-hidden="true" />
                  <p>
                    {hasStoredContact
                      ? 'Recordamos tus datos solo en este dispositivo para que no tengas que escribirlos la próxima vez.'
                      : 'Tus datos se guardarán solo en este dispositivo para tu próxima cotización.'}
                  </p>
                  {hasStoredContact ? (
                    <button type="button" className="client-cache-forget" onClick={forgetContact}>
                      Olvidar mis datos
                    </button>
                  ) : null}
                </div>
                <FormError message={error} />
                <div className="client-wizard-actions client-wizard-actions-end">
                  <Button type="submit" variant="primary" size="lg" icon={ArrowRight}>
                    Continuar
                  </Button>
                </div>
              </form>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <div className="client-step-intro">
                <span className="client-step-kicker">Paso 2 de 4</span>
                <h2>Modelos y cantidad</h2>
                <p>
                  Agrega uno o varios modelos. El estimado se recalcula en vivo al cambiar el perfil, la cantidad o los
                  materiales.
                </p>
              </div>

              <form className="client-model-add" onSubmit={handleAddModel}>
                <label className="field" htmlFor="client-model-url">
                  <span className="field-label">Enlace de MakerWorld o Printables</span>
                  <div className="client-link-row">
                    <div className="input-icon-wrap">
                      <Link2 size={17} aria-hidden="true" />
                      <input
                        id="client-model-url"
                        className="input has-icon"
                        type="url"
                        inputMode="url"
                        autoComplete="url"
                        placeholder="https://makerworld.com/en/models/..."
                        value={linkInput}
                        onChange={(event) => {
                          setLinkInput(event.target.value);
                          setError('');
                        }}
                        required
                        disabled={models.length >= MAX_PORTAL_MODELS}
                      />
                    </div>
                    <Button
                      type="submit"
                      variant="primary"
                      icon={Plus}
                      loading={analyzing}
                      disabled={!linkInput.trim() || models.length >= MAX_PORTAL_MODELS}
                    >
                      Agregar modelo
                    </Button>
                  </div>
                  <span className="field-hint">
                    Hasta {MAX_PORTAL_MODELS} modelos. Leemos el título, la cantidad de gramos y el tiempo de impresión.
                    Para archivos propios, escríbenos por WhatsApp.
                  </span>
                </label>
              </form>

              <FormError message={error} />

              {models.length === 0 ? (
                <div className="client-models-empty">
                  <Sparkles size={19} aria-hidden="true" />
                  <p>Aún no has agregado modelos. Pega el primer enlace para empezar.</p>
                </div>
              ) : (
                <div className="client-models-list">
                  <div className="client-models-count">
                    {models.length} {models.length === 1 ? 'modelo agregado' : 'modelos agregados'}
                  </div>
                  {models.map((model, index) => {
                    const profile = selectedProfile(model);
                    const totalGrams = modelGramsForUnit(model);
                    return (
                      <article className="client-model-entry" key={model.id}>
                        <div className="client-model-entry-head">
                          <div className="client-model-entry-identity">
                            <ModelThumb
                              src={modelCoverUrl(model)}
                              alt={`Miniatura de ${model.title}`}
                              className="client-model-entry-thumb"
                            />
                            <div>
                              <span className="client-source-chip">
                                <CheckCircle2 size={14} aria-hidden="true" /> Modelo {index + 1}
                              </span>
                              <h3>{model.title}</h3>
                            </div>
                          </div>
                          <IconButton
                            label={`Quitar ${model.title}`}
                            variant="danger"
                            onClick={() => removeModel(model.id)}
                          >
                            <Trash2 size={17} />
                          </IconButton>
                        </div>

                        <div className="client-model-entry-body">
                          {model.profiles.length > 1 ? (
                            <label className="field" htmlFor={`profile-${model.id}`}>
                              <span className="field-label">Perfil de impresión</span>
                              <select
                                id={`profile-${model.id}`}
                                className="select"
                                value={model.selectedProfileId ?? ''}
                                onChange={(event) => handleProfileChange(model.id, event.target.value)}
                              >
                                {model.profiles.map((entry) => (
                                  <option key={entry.id} value={entry.id}>
                                    {entry.title || 'Perfil'} · {Number(entry.grams).toFixed(1)} g ·{' '}
                                    {formatDuration(entry.seconds)}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : (
                            <span className="client-model-entry-profile">{profile?.title || 'Perfil de impresión'}</span>
                          )}
                          <div className="client-model-entry-meta">
                            <span>
                              <Weight size={15} aria-hidden="true" /> {totalGrams.toFixed(1)} g/u
                            </span>
                            <span>
                              <Clock size={15} aria-hidden="true" /> {formatDuration(profile?.seconds || 0)}
                            </span>
                          </div>
                        </div>

                        <div className="client-model-entry-foot">
                          <a
                            className="client-inline-link"
                            href={safeExternalUrl(model.url)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Ver modelo <ExternalLink size={13} aria-hidden="true" />
                          </a>
                          <div className="client-model-qty">
                            <span className="field-label">Cantidad</span>
                            <div className="client-stepper client-stepper-sm" role="group" aria-label={`Cantidad de ${model.title}`}>
                              <button
                                type="button"
                                onClick={() => handleQuantity(model.id, model.quantity - 1)}
                                disabled={model.quantity <= 1}
                                aria-label={`Disminuir cantidad de ${model.title}`}
                              >
                                <Minus size={17} aria-hidden="true" />
                              </button>
                              <output aria-live="polite">{model.quantity}</output>
                              <button
                                type="button"
                                onClick={() => handleQuantity(model.id, model.quantity + 1)}
                                disabled={model.quantity >= MAX_PORTAL_QUANTITY}
                                aria-label={`Aumentar cantidad de ${model.title}`}
                              >
                                <Plus size={17} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                        <ModelEstimate
                          estimate={liveEstimate}
                          model={model}
                          updating={liveEstimateStatus === 'loading'}
                        />
                      </article>
                    );
                  })}
                </div>
              )}

              {models.length > 0 ? (
                <PortalLiveEstimate
                  estimate={liveEstimate}
                  status={liveEstimateStatus}
                  error={liveEstimateError}
                  showVes={config?.showVes !== false}
                  vesLabel={config?.vesLabel || 'Bs.'}
                  onRetry={() => setLiveEstimateAttempt((value) => value + 1)}
                />
              ) : null}

              <div className="client-wizard-actions">
                <Button type="button" variant="ghost" icon={ArrowLeft} onClick={handleGoBack}>
                  Atrás
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  icon={ArrowRight}
                  onClick={continueToMaterials}
                  disabled={models.length === 0 || analyzing}
                >
                  Elegir materiales
                </Button>
              </div>
            </>
          ) : null}

          {step === 3 ? (
            <>
              <div className="client-step-intro">
                <span className="client-step-kicker">Paso 3 de 4</span>
                <h2>Materiales y colores</h2>
                <p>
                  Elige el filamento de cada color. Si quieres más de un color en un modelo, agrégalo y el reparto de
                  gramos se ajusta solo. El estimado cambia con cada material que elijas.
                </p>
              </div>

              {materials.length === 0 ? (
                <p className="client-inline-warning">
                  No hay materiales habilitados en el portal en este momento. Escríbenos por WhatsApp para cotizar.
                </p>
              ) : (
                <div className="client-material-list">
                  {models.map((model, index) => {
                    const profile = selectedProfile(model);
                    const coverUrl = safeExternalUrl(profile?.cover || model.coverUrl || '');
                    return (
                      <article className="client-material-entry" key={model.id}>
                        <div className="client-material-entry-head">
                          <div className="client-material-entry-identity">
                            <ModelThumb
                              src={coverUrl}
                              alt={`Miniatura de ${model.title}`}
                              className="client-material-entry-cover"
                            />
                            <div className="client-material-entry-title">
                              <span className="client-step-kicker">
                                Modelo {index + 1} de {models.length}
                              </span>
                              <h3>{model.title}</h3>
                              <p>
                                {model.quantity} {model.quantity === 1 ? 'unidad' : 'unidades'} ·{' '}
                                {modelGramsForUnit(model).toFixed(1)} g/u · {formatDuration(profile?.seconds || 0)}
                              </p>
                            </div>
                          </div>
                          <span className="client-material-count">
                            {model.lines.length} {model.lines.length === 1 ? 'color' : 'colores'}
                          </span>
                        </div>
                        <ModelMaterialLines
                          model={model}
                          materials={materials}
                          onAddColor={() => handleAddColor(model.id)}
                          onRemoveColor={(lineIndex) => handleRemoveColor(model.id, lineIndex)}
                          onColorMaterial={(lineIndex, filamentId) => handleColorMaterial(model.id, lineIndex, filamentId)}
                        />
                        <ModelEstimate
                          estimate={liveEstimate}
                          model={model}
                          updating={liveEstimateStatus === 'loading'}
                        />
                      </article>
                    );
                  })}
                </div>
              )}

              <FormError message={error} />
              {models.length > 0 ? (
                <PortalLiveEstimate
                  estimate={liveEstimate}
                  status={liveEstimateStatus}
                  error={liveEstimateError}
                  showVes={config?.showVes !== false}
                  vesLabel={config?.vesLabel || 'Bs.'}
                  onRetry={() => setLiveEstimateAttempt((value) => value + 1)}
                />
              ) : null}
              <div className="client-wizard-actions">
                <Button type="button" variant="ghost" icon={ArrowLeft} onClick={handleGoBack}>
                  Atrás
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  icon={ArrowRight}
                  onClick={continueToReview}
                  disabled={materials.length === 0}
                >
                  Revisar solicitud
                </Button>
              </div>
            </>
          ) : null}

          {step === 4 ? (
            <>
              <div className="client-step-intro">
                <span className="client-step-kicker">Paso 4 de 4</span>
                <h2>Revisa tu solicitud</h2>
                <p>
                  Comprueba los modelos, cantidades y colores. El estimado ya refleja tus opciones y lo validamos en el
                  servidor al confirmar.
                </p>
              </div>

              <div className="client-review-contact">
                <div>
                  <span className="client-review-label">Tus datos</span>
                  <strong>{contact.name}</strong>
                  <small>{contact.phone}</small>
                </div>
                <button
                  type="button"
                  className="mini-link-btn"
                  onClick={() => {
                    setContactReturnStep(4);
                    setStep(1);
                  }}
                >
                  Editar
                </button>
              </div>

              <div className="client-review-models">
                {models.map((model, index) => (
                  <article className="client-review-model" key={model.id}>
                    <div className="client-review-model-head">
                      <div className="client-review-model-identity">
                        <ModelThumb
                          src={modelCoverUrl(model)}
                          alt={`Miniatura de ${model.title}`}
                          className="client-review-model-thumb"
                        />
                        <div>
                          <span className="client-review-label">Modelo {index + 1}</span>
                          <h3>{model.title}</h3>
                        </div>
                      </div>
                      <span className="client-review-qty">×{model.quantity}</span>
                    </div>
                    <div className="client-review-colors">
                      {model.lines.map((line) => {
                        const material = materialForLine(materials, line) || materials[0];
                        return (
                          <span key={line.id}>
                            <span
                              className="client-color-dot"
                              style={{ background: material?.color || '#10B981' }}
                            />
                            <span>
                              {material ? materialName(material) : 'Material'}
                              <small>
                                {material ? colorName(material.color) : 'Color'} · {Number(line.grams || 0).toFixed(1)} g/u
                              </small>
                            </span>
                          </span>
                        );
                      })}
                    </div>
                    <div className="client-review-meta">
                      {formatDuration(selectedProfile(model)?.seconds || 0)} ·{' '}
                      {linesGramsTotal(model.lines).toFixed(1)} g/u
                    </div>
                    <ModelEstimate
                      estimate={liveEstimate}
                      model={model}
                      updating={liveEstimateStatus === 'loading'}
                    />
                  </article>
                ))}
              </div>

              <PortalLiveEstimate
                estimate={liveEstimate}
                status={liveEstimateStatus}
                error={liveEstimateError}
                showVes={config?.showVes !== false}
                vesLabel={config?.vesLabel || 'Bs.'}
                onRetry={() => setLiveEstimateAttempt((value) => value + 1)}
              />
              <FormError message={error} />
              <p className="client-review-note">
                Al confirmar se crea una solicitud pendiente de revisión. No pagas nada en línea y el precio final se
                acuerda con el responsable de ventas.
              </p>
              <div className="client-wizard-actions">
                <Button type="button" variant="ghost" icon={ArrowLeft} onClick={handleGoBack} disabled={submitting}>
                  Atrás
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  icon={Sparkles}
                  loading={submitting}
                  onClick={handleSubmit}
                >
                  {submitting ? 'Enviando tu solicitud…' : 'Confirmar mi solicitud'}
                </Button>
              </div>
            </>
          ) : null}
        </section>

        {config?.business?.whatsapp ? (
          <p className="client-wizard-help">
            ¿Tienes un archivo propio o dudas?{' '}
            <a
              href={`https://wa.me/${whatsappPhone(config.business.whatsapp)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Escríbenos por WhatsApp
            </a>
          </p>
        ) : null}
      </div>
    </ClientShell>
  );
}
