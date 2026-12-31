import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  MessageCircle,
  Minus,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Weight,
} from 'lucide-react';
import ClientShell from '../components/ClientShell.jsx';
import { Button } from '../components/ui.jsx';
import { formatDuration, formatMoney, formatVes } from '../js/calculator.js';
import { copyToClipboard, safeExternalUrl, whatsappPhone } from '../lib/browser.js';
import {
  analyzeModelLink,
  createPublicQuoteRequest,
  fetchPortalConfig,
} from '../lib/publicPortal.js';

function normalType(value = '') {
  return String(value || '').trim().toUpperCase();
}

function materialLabel(name = '', type = '') {
  const cleanName = String(name || '').trim();
  const cleanType = String(type || '').trim();
  if (!cleanName) return cleanType || 'Material';
  if (!cleanType || cleanName.toUpperCase() === cleanType.toUpperCase()) return cleanName;
  return `${cleanName} · ${cleanType}`;
}

function materialMessageLabel(name = '', type = '') {
  const cleanName = String(name || '').trim();
  const cleanType = String(type || '').trim();
  if (!cleanType || cleanName.toUpperCase() === cleanType.toUpperCase()) return cleanName || cleanType || 'Material';
  return cleanName ? `${cleanName} (${cleanType})` : cleanType;
}

function trackingAddress(token) {
  return `${window.location.origin}/cliente/estado/${token}`;
}

function buildClientWhatsapp(result, form, trackingUrl, vesLabel = 'Bs.') {
  const currencyLine = result.ves_rate > 0
    ? ` (aprox. ${formatVes(result.estimated_total_ves, vesLabel)})`
    : '';
  return [
    `Hola, soy ${form.name.trim()}.`,
    `Quiero cotizar este modelo de ${result.business_name || 'impresión 3D'}:`,
    `*${result.model_title || 'Modelo sin título'}*`,
    `Enlace: ${form.url.trim()}`,
    `Material: ${materialMessageLabel(result.material_name, result.material_type)}`,
    `Cantidad: ${result.quantity}`,
    `Precio base estimado: ${formatMoney(result.estimated_total, result.currency)}${currencyLine}`,
    `Referencia: *${result.reference}*`,
    '',
    'Entiendo que es un precio base estimado y que puede subir o bajar después de revisar el modelo y acordar el precio final.',
    ...(trackingUrl ? [`Seguimiento de mi solicitud: ${trackingUrl}`] : []),
  ].join('\n');
}

export default function ClientPortalPage() {
  const [config, setConfig] = useState(null);
  const [status, setStatus] = useState('loading');
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState({ name: '', phone: '', url: '' });
  const [model, setModel] = useState(null);
  const [profileId, setProfileId] = useState(null);
  const [materialId, setMaterialId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const resultRef = useRef(null);

  async function loadConfig() {
    setStatus('loading');
    setLoadError('');
    try {
      const data = await fetchPortalConfig();
      if (!data) throw new Error('El portal todavía no tiene configuración.');
      setConfig(data);
      setMaterialId((current) => {
        if (current && data.materials?.some((m) => m.id === current)) return current;
        return data.materials?.[0]?.id || '';
      });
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
    if (result) {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [result]);

  const materials = config?.materials || [];
  const selectedMaterial = useMemo(
    () => materials.find((m) => m.id === materialId) || materials[0] || null,
    [materials, materialId]
  );
  const selectedProfile = useMemo(
    () => model?.profiles?.find((p) => Number(p.id) === Number(profileId)) || model?.profiles?.[0] || null,
    [model, profileId]
  );
  const businessName = config?.business?.name || 'TRiDY';
  const coverUrl = safeExternalUrl(model?.coverUrl || selectedProfile?.cover || '');
  const hasMaterials = materials.length > 0;

  useEffect(() => {
    if (result) {
      document.title = `Seguimiento ${result.reference} · ${result.business_name || businessName}`;
    } else {
      document.title = `Cotiza tu impresión 3D · ${businessName}`;
    }
  }, [result, businessName]);

  function updateLink(value) {
    setForm((prev) => ({ ...prev, url: value }));
    if (model || result) {
      setModel(null);
      setProfileId(null);
      setFormError('');
    }
  }

  function chooseMaterialForProfile(profile) {
    const hints = (profile?.filaments || [])
      .map((f) => normalType(f.type))
      .filter(Boolean);
    const match = materials.find((m) => hints.includes(normalType(m.type)));
    return match?.id || '';
  }

  async function handleAnalyze() {
    const cleanUrl = form.url.trim();
    setFormError('');
    if (!safeExternalUrl(cleanUrl)) {
      setFormError('Pega un enlace válido de MakerWorld o Printables (debe empezar por https://).');
      return;
    }
    setAnalyzing(true);
    setResult(null);
    try {
      const data = await analyzeModelLink(cleanUrl);
      setModel(data);
      const preferred =
        data.profiles.find((p) => Number(p.id) === Number(data.selectedProfileId)) || data.profiles[0];
      setProfileId(preferred?.id ?? null);
      setMaterialId(chooseMaterialForProfile(preferred) || materials[0]?.id || '');
      setQuantity(1);
    } catch (err) {
      setModel(null);
      setProfileId(null);
      setFormError(err?.message || 'No se pudo analizar el enlace. Prueba con otro o escríbenos por WhatsApp.');
    } finally {
      setAnalyzing(false);
    }
  }

  function handleProfileChange(value) {
    const next = model?.profiles?.find((p) => String(p.id) === value) || null;
    setProfileId(next?.id ?? null);
    const suggested = chooseMaterialForProfile(next);
    if (suggested) setMaterialId(suggested);
  }

  function changeQuantity(delta) {
    setQuantity((prev) => Math.min(50, Math.max(1, Number(prev) + delta)));
  }

  async function handleCalculate(event) {
    event.preventDefault();
    setFormError('');
    if (!model || !selectedProfile) {
      setFormError('Analiza primero el enlace del modelo para obtener gramos y tiempo.');
      return;
    }
    if (form.name.trim().length < 2) {
      setFormError('Escribe tu nombre para que sepamos con quién hablar.');
      return;
    }
    if (whatsappPhone(form.phone).length < 7) {
      setFormError('Escribe un número de WhatsApp válido.');
      return;
    }
    if (!selectedMaterial) {
      setFormError('No hay materiales disponibles para cotizar en este momento. Escríbenos por WhatsApp.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await createPublicQuoteRequest({
        clientName: form.name.trim(),
        clientPhone: form.phone.trim(),
        modelUrl: form.url.trim(),
        modelTitle: model.title || 'Modelo sin título',
        profileName: selectedProfile.title || '',
        seconds: Number(selectedProfile.seconds) || 0,
        grams: Number(selectedProfile.grams) || 0,
        filamentId: selectedMaterial.id,
        quantity,
      });
      setResult(created);
    } catch (err) {
      setFormError(err?.message || 'No se pudo calcular el estimado. Inténtalo de nuevo.');
    } finally {
      setSubmitting(false);
    }
  }

  function startAnother() {
    setResult(null);
    setModel(null);
    setProfileId(null);
    setForm((prev) => ({ name: prev.name, phone: prev.phone, url: '' }));
    setFormError('');
    setCopied(false);
    setQuantity(1);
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
    const waNumber = whatsappPhone(result.whatsapp || config?.business?.whatsapp || '');
    const trackingUrl = trackingAddress(result.public_token);
    const message = buildClientWhatsapp(result, form, trackingUrl, config?.vesLabel);
    const waHref = `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
    const showVes = config?.showVes !== false && Number(result.ves_rate) > 0;
    return (
      <ClientShell config={config} compact>
        <div className="client-result-layout" ref={resultRef}>
          <section className="client-result-card">
            <span className="client-success-mark">
              <CheckCircle2 size={30} aria-hidden="true" />
            </span>
            <span className="client-eyebrow">Solicitud {result.reference}</span>
            <h1>Tu estimado está listo</h1>
            <p className="client-result-lead">
              Guardamos tu solicitud para que el equipo la revise. Envíala por WhatsApp para que la reciba y te
              confirme el precio final.
            </p>

            <div className="client-estimate-box">
              <span className="client-estimate-label">Precio base estimado</span>
              <strong>{formatMoney(result.estimated_total, result.currency)}</strong>
              {result.quantity > 1 ? (
                <small>
                  {formatMoney(result.estimated_unit_price, result.currency)} por unidad · {result.quantity} unidades
                </small>
              ) : null}
              {showVes ? (
                <span className="client-estimate-ves">
                  Aprox. {formatVes(result.estimated_total_ves, config?.vesLabel || 'Bs.')} a tasa {Number(result.ves_rate).toFixed(2)}
                </span>
              ) : null}
            </div>

            <div className="client-disclaimer" role="note">
              <ShieldCheck size={18} aria-hidden="true" />
              <p>{result.disclaimer || config?.disclaimer}</p>
            </div>

            <dl className="client-summary-list">
              <div>
                <dt>Modelo</dt>
                <dd>{result.model_title || 'Modelo sin título'}</dd>
              </div>
              <div>
                <dt>Material</dt>
                <dd>
                  <span className="client-color-dot" style={{ background: result.material_color || '#AAFF01' }} />
                  {materialLabel(result.material_name, result.material_type)}
                </dd>
              </div>
              <div>
                <dt>Cantidad</dt>
                <dd>{result.quantity}</dd>
              </div>
              <div>
                <dt>Referencia</dt>
                <dd><strong>{result.reference}</strong></dd>
              </div>
            </dl>

            <div className="client-result-actions">
              <a className="btn btn-primary btn-lg btn-full" href={waHref} target="_blank" rel="noopener noreferrer">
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
              Cotizar otro modelo <ArrowRight size={15} aria-hidden="true" />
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
                    <strong>Revisamos tu modelo</strong>
                    <small>Comprobamos el material, el tiempo y el resultado real de impresión.</small>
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
            {result.material_color ? (
              <div className="client-color-note">
                <span className="client-color-dot" style={{ background: result.material_color }} />
                <p>Color elegido para tu impresión. El tono puede variar ligeramente según el lote del filamento.</p>
              </div>
            ) : null}
          </aside>
        </div>
      </ClientShell>
    );
  }

  return (
    <ClientShell config={config}>
      <section className="client-hero">
        <span className="client-eyebrow">
          <Sparkles size={15} aria-hidden="true" /> Impresión 3D a medida
        </span>
        <h1>Tu idea impresa en 3D, con un precio claro desde el inicio.</h1>
        <p>
          Pega el enlace de un modelo de MakerWorld o Printables, elige el material y la cantidad. Te damos un
          estimado al instante para que puedas decidir.
        </p>
      </section>

      <div className="client-layout">
        <section className="client-form-card" aria-labelledby="client-form-title">
          <div className="client-card-head">
            <div>
              <span className="client-step-kicker">Cotizador</span>
              <h2 id="client-form-title">Cuéntanos qué quieres imprimir</h2>
            </div>
            <span className="client-badge-soft">
              <ShieldCheck size={15} aria-hidden="true" /> Sin cuenta
            </span>
          </div>

          <form onSubmit={handleCalculate} className="client-form">
            <fieldset className="client-fieldset">
              <legend>
                <span>1</span> Tus datos
              </legend>
              <div className="client-form-grid">
                <label className="field" htmlFor="client-name">
                  <span className="field-label">Nombre</span>
                  <input
                    id="client-name"
                    className="input"
                    type="text"
                    autoComplete="name"
                    placeholder="Nombre y apellido"
                    value={form.name}
                    onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                    required
                    maxLength={120}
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
                    value={form.phone}
                    onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                    required
                    maxLength={25}
                  />
                </label>
              </div>
            </fieldset>

            <fieldset className="client-fieldset">
              <legend>
                <span>2</span> El modelo
              </legend>
              <label className="field" htmlFor="client-url">
                <span className="field-label">Enlace de MakerWorld o Printables</span>
                <div className="client-link-row">
                  <div className="input-icon-wrap">
                    <Link2 size={17} aria-hidden="true" />
                    <input
                      id="client-url"
                      className="input has-icon"
                      type="url"
                      inputMode="url"
                      autoComplete="url"
                      placeholder="https://makerworld.com/en/models/..."
                      value={form.url}
                      onChange={(e) => updateLink(e.target.value)}
                      required
                    />
                  </div>
                  <Button
                    variant="secondary"
                    icon={RefreshCw}
                    onClick={handleAnalyze}
                    loading={analyzing}
                    disabled={!form.url.trim()}
                  >
                    Analizar modelo
                  </Button>
                </div>
                <span className="field-hint">
                  Leemos el título, los gramos y el tiempo de impresión del perfil público. Sube archivos: pídelo por
                  WhatsApp.
                </span>
              </label>

              {model ? (
                <div className="client-model-card">
                  {coverUrl ? (
                    <div className="client-model-cover">
                      <img src={coverUrl} alt="" loading="lazy" onError={(e) => { e.currentTarget.parentElement.style.display = 'none'; }} />
                    </div>
                  ) : null}
                  <div className="client-model-body">
                    <div className="client-model-title-row">
                      <div>
                        <span className="client-source-chip">
                          <CheckCircle2 size={14} aria-hidden="true" />
                          Modelo detectado
                        </span>
                        <h3>{model.title || 'Modelo sin título'}</h3>
                      </div>
                    </div>
                    {model.profiles.length > 1 ? (
                      <label className="field" htmlFor="client-profile">
                        <span className="field-label">Perfil de impresión</span>
                        <select
                          id="client-profile"
                          className="select"
                          value={profileId ?? ''}
                          onChange={(e) => handleProfileChange(e.target.value)}
                        >
                          {model.profiles.map((profile) => (
                            <option key={profile.id} value={profile.id}>
                              {profile.title || 'Perfil'} · {Number(profile.grams).toFixed(1)} g · {formatDuration(profile.seconds)}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                    <div className="client-model-stats">
                      <span>
                        <Weight size={17} aria-hidden="true" />
                        <small>Material</small>
                        <strong>{Number(selectedProfile?.grams || 0).toFixed(1)} g</strong>
                      </span>
                      <span>
                        <Clock size={17} aria-hidden="true" />
                        <small>Tiempo</small>
                        <strong>{formatDuration(selectedProfile?.seconds || 0)}</strong>
                      </span>
                      {selectedProfile?.title ? (
                        <span className="client-model-profile">
                          <Package size={17} aria-hidden="true" />
                          <small>Perfil</small>
                          <strong>{selectedProfile.title}</strong>
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}
            </fieldset>

            <fieldset className="client-fieldset">
              <legend>
                <span>3</span> Material y cantidad
              </legend>
              {hasMaterials ? (
                <div className="client-material-block">
                  <div className="client-material-head">
                    <span className="field-label">Elige tu filamento</span>
                    <small>{materials.length} {materials.length === 1 ? 'opción disponible' : 'opciones disponibles'}</small>
                  </div>
                  <div className="client-material-grid" role="radiogroup" aria-label="Material de impresión">
                    {materials.map((material) => {
                      const active = selectedMaterial?.id === material.id;
                      return (
                        <button
                          key={material.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`client-material-option ${active ? 'active' : ''}`}
                          onClick={() => setMaterialId(material.id)}
                        >
                          <span className="client-color-swatch" style={{ background: material.color || '#AAFF01' }} />
                          <span className="client-material-copy">
                            <strong>{material.name}</strong>
                            <small>{material.type} · color de impresión</small>
                          </span>
                          <span className="client-material-check" aria-hidden="true">
                            <Check size={14} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="client-inline-warning">
                  No hay materiales habilitados en el portal en este momento. Escríbenos por WhatsApp para cotizar.
                </p>
              )}

              <div className="client-quantity-row">
                <div>
                  <span className="field-label">Cantidad</span>
                  <span className="field-hint">¿Cuántas unidades iguales quieres?</span>
                </div>
                <div className="client-stepper" role="group" aria-label="Cantidad de unidades">
                  <button
                    type="button"
                    onClick={() => changeQuantity(-1)}
                    disabled={quantity <= 1}
                    aria-label="Disminuir cantidad"
                  >
                    <Minus size={19} aria-hidden="true" />
                  </button>
                  <output aria-live="polite">{quantity}</output>
                  <button
                    type="button"
                    onClick={() => changeQuantity(1)}
                    disabled={quantity >= 50}
                    aria-label="Aumentar cantidad"
                  >
                    <Plus size={19} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </fieldset>

            {formError ? (
              <p className="form-error" role="alert">
                <AlertTriangle size={17} aria-hidden="true" /> <span>{formError}</span>
              </p>
            ) : null}

            <button type="submit" className="btn btn-primary btn-lg btn-full client-submit" disabled={submitting || !model || !hasMaterials}>
              {submitting ? <RefreshCw size={19} className="spin" aria-hidden="true" /> : <Sparkles size={19} aria-hidden="true" />}
              <span>{submitting ? 'Calculando tu estimado…' : 'Ver mi precio estimado'}</span>
            </button>
            <p className="client-fineprint">
              Al continuar se crea una solicitud pendiente de revisión. No pagas nada en línea y el precio final se
              acuerda con el responsable de ventas.
            </p>
          </form>
        </section>

        <aside className="client-side">
          <div className="client-how-card">
            <span className="client-eyebrow">Así de fácil</span>
            <h2>De la idea a la impresión, sin vueltas.</h2>
            <ol className="client-steps">
              <li>
                <span>1</span>
                <div>
                  <strong>Comparte el modelo</strong>
                  <small>Un enlace público de MakerWorld o Printables.</small>
                </div>
              </li>
              <li>
                <span>2</span>
                <div>
                  <strong>Elige tu material</strong>
                  <small>Tipo, color y cantidad. Nosotros nos encargamos del resto.</small>
                </div>
              </li>
              <li>
                <span>3</span>
                <div>
                  <strong>Recibe un estimado</strong>
                  <small>Lo revisamos contigo por WhatsApp y acordamos el precio final.</small>
                </div>
              </li>
            </ol>
          </div>
          <div className="client-help-card">
            <span className="client-help-icon">
              <MessageCircle size={20} aria-hidden="true" />
            </span>
            <h3>¿Tienes dudas o un archivo propio?</h3>
            <p>Escríbenos directamente y te ayudamos a cotizar tu pieza.</p>
            <a
              className="btn btn-secondary btn-sm"
              href={`https://wa.me/${whatsappPhone(config?.business?.whatsapp)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={16} aria-hidden="true" /> Escribir por WhatsApp
            </a>
          </div>
          <p className="client-muted-note">
            El estimado público se calcula con la configuración vigente del taller. Los precios pueden cambiar tras
            revisar el modelo.
          </p>
        </aside>
      </div>
    </ClientShell>
  );
}
