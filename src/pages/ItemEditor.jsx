import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
  Clock,
  ExternalLink,
  FileBox,
  Layers,
  Link2,
  Plus,
  Printer,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppProvider.jsx';
import { Button, IconButton, Modal, Segmented } from '../components/ui.jsx';
import { calculateCost, formatDuration, formatMoney, getPrinterHourlyRates } from '../js/calculator.js';
import { buildItemRecord, createDefaultItemConfig, applyProfileToConfig, uid } from '../js/itemHelpers.js';
import { getCurrencyMeta } from '../js/currency.js';
import { parsePastedText, parseThreeMfFile } from '../js/smartParser.js';
import { safeExternalUrl } from '../lib/browser.js';

function toNum(v, fallback = 0) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

function parsePriceOverride(value) {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(String(value).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

export default function ItemEditor({ open, item, defaultName = 'Producto', onClose, onSave }) {
  const { brand, filaments, printers, serviceOptions, pushToast } = useApp();
  const money = (value) => formatMoney(value, brand.workingCurrency || 'EUR');
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [config, setConfig] = useState(() => createDefaultItemConfig({ brand, printers, filaments }));
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importMode, setImportMode] = useState('link');
  const [sourceUrl, setSourceUrl] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [importStatus, setImportStatus] = useState(null);
  const [extractedModel, setExtractedModel] = useState(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [packageIds, setPackageIds] = useState([]);
  const [postProcessIds, setPostProcessIds] = useState([]);
  const [legacyExtrasCost, setLegacyExtrasCost] = useState(0);
  const [priceOverride, setPriceOverride] = useState('');
  const fileInputRef = useRef(null);

  const packageOptions = useMemo(
    () => serviceOptions.filter((option) => option.kind === 'empaque' && option.active !== false),
    [serviceOptions]
  );
  const postProcessOptions = useMemo(
    () => serviceOptions.filter((option) => option.kind === 'postproceso' && option.active !== false),
    [serviceOptions]
  );

  useEffect(() => {
    if (!open) return;
    const defaults = createDefaultItemConfig({ brand, printers, filaments });
    if (item) {
      const serviceFieldsPresent =
        Array.isArray(item.config?.packageOptionIds) || Array.isArray(item.config?.postProcessOptionIds);
      const initialPackages = (Array.isArray(item.config?.packageOptionIds) ? item.config.packageOptionIds : []).filter(
        (id) => packageOptions.some((option) => option.id === id)
      );
      const initialPostProcesses = (
        Array.isArray(item.config?.postProcessOptionIds) ? item.config.postProcessOptionIds : []
      ).filter((id) => postProcessOptions.some((option) => option.id === id));
      const legacyCost = serviceFieldsPresent
        ? Math.max(0, Number(item.config?.legacyExtrasCost) || 0)
        : Math.max(0, Number(item.config?.extrasCost) || 0) + Math.max(0, Number(item.config?.flatPostProcess) || 0);
      const sourceLines =
        Array.isArray(item.config?.filaments) && item.config.filaments.length
          ? item.config.filaments
          : defaults.filaments;
      const syncedLines = sourceLines.map((line) => {
        const spool = filaments.find((filament) => filament.id === line.filamentId);
        return {
          ...line,
          label: spool?.name || line.label || 'Material',
          color: line.color || spool?.color || '#10B981',
          grams: Math.max(0, Number(line.grams) || 0),
          pricePerKg: Math.max(0, Number(spool?.pricePerKg ?? line.pricePerKg ?? 0)),
        };
      });
      setConfig({
        ...defaults,
        ...item.config,
        filaments: syncedLines,
        // Los costos del taller y la ganancia base viven en Ajustes. Al editar
        // un producto se aplican los valores vigentes, no los del snapshot anterior.
        electricityRate: Number(brand.defaultElectricityRate ?? defaults.electricityRate),
        laborRate: Number(brand.defaultLaborRate ?? defaults.laborRate),
        prepMinutes: Number(brand.defaultPrepMinutes ?? defaults.prepMinutes),
        failurePct: Number(brand.defaultFailurePct ?? defaults.failurePct),
        pricingMode: brand.defaultPricingMode === 'margin' ? 'margin' : 'markup',
        profitPct: Number(brand.defaultMarkupPct ?? defaults.profitPct),
        rounding: brand.defaultRounding || defaults.rounding,
        minPrice: Number(brand.defaultMinPrice ?? defaults.minPrice),
        purgeGrams: Number(brand.defaultPurgeGrams ?? defaults.purgeGrams),
        packageOptionIds: initialPackages,
        postProcessOptionIds: initialPostProcesses,
        legacyExtrasCost: legacyCost,
        modelName: item.name || item.config?.modelName || '',
        discountPct: 0,
      });
      setPackageIds(initialPackages);
      setPostProcessIds(initialPostProcesses);
      setLegacyExtrasCost(legacyCost);
      setPriceOverride(
        item.priceOverride !== null && item.priceOverride !== undefined ? String(item.priceOverride) : ''
      );
      setName(item.name || '');
      setQuantity(item.quantity || 1);
      setShowAdvanced(false);
      setManualMode(true);
      setShowImport(false);
    } else {
      setConfig(defaults);
      setPackageIds([]);
      setPostProcessIds([]);
      setLegacyExtrasCost(0);
      setPriceOverride('');
      setName('');
      setQuantity(1);
      setShowAdvanced(false);
      setManualMode(false);
      setShowImport(false);
    }
    setImportMode('link');
    setSourceUrl(item?.config?.sourceUrl || '');
    setPasteText('');
    setImportStatus(null);
    setExtractedModel(null);
    setIsExtracting(false);
    // Solo reinicializa cuando se abre el modal o cambia el producto editado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.id]);

  const packageOptionTotal = useMemo(
    () => packageOptions.reduce((sum, option) => (packageIds.includes(option.id) ? sum + (Number(option.cost) || 0) : sum), 0),
    [packageOptions, packageIds]
  );
  const postProcessTotal = useMemo(
    () =>
      postProcessOptions.reduce(
        (sum, option) => (postProcessIds.includes(option.id) ? sum + (Number(option.cost) || 0) : sum),
        0
      ),
    [postProcessOptions, postProcessIds]
  );
  const effectiveConfig = useMemo(
    () => ({
      ...config,
      packageOptionIds: packageIds,
      postProcessOptionIds: postProcessIds,
      legacyExtrasCost,
      extrasCost: packageOptionTotal + legacyExtrasCost,
      flatPostProcess: postProcessTotal,
    }),
    [config, packageIds, postProcessIds, legacyExtrasCost, packageOptionTotal, postProcessTotal]
  );
  const calc = useMemo(
    () => calculateCost({ ...effectiveConfig, quantity, discountPct: 0 }, printers, brand),
    [effectiveConfig, quantity, printers, brand]
  );
  const overrideValue = parsePriceOverride(priceOverride);
  const finalCalc = useMemo(() => {
    if (overrideValue === null || !calc.isReady) return calc;
    const unitFinalPrice = Math.round(overrideValue * 100) / 100;
    const totalFinalPrice = Math.round(unitFinalPrice * calc.qty * 100) / 100;
    const unitProfit = unitFinalPrice - calc.unitBaseCost;
    const totalProfit = totalFinalPrice - calc.totalBaseCost;
    return {
      ...calc,
      unitFinalPrice,
      totalFinalPrice,
      unitProfit,
      totalProfit,
      effectiveMarginPct: totalFinalPrice > 0 ? (totalProfit / totalFinalPrice) * 100 : 0,
      effectiveMarkupPct: calc.totalBaseCost > 0 ? (totalProfit / calc.totalBaseCost) * 100 : 0,
    };
  }, [calc, overrideValue]);
  const priceOverrideInvalid = priceOverride.trim() !== '' && overrideValue === null;
  const selectedPrinter = printers.find((p) => p.id === config.printerId) || printers[0] || null;
  const hourly = getPrinterHourlyRates(selectedPrinter, brand.defaultElectricityRate);
  const displayName = (name || defaultName || 'Producto').trim();
  const designUrl = safeExternalUrl(config.sourceUrl);
  const showProduct = Boolean(item) || manualMode || Boolean(extractedModel?.ok);
  const showQuickImport = (!item && !manualMode) || (item && showImport);
  const missingTime = calc.totalHours <= 0;
  const missingMaterial = calc.mainGrams <= 0;
  const readinessMessage =
    missingTime && missingMaterial
      ? 'Ingresa el tiempo de impresión y los gramos de material para calcular el costo y el precio.'
      : missingTime
        ? 'Ingresa el tiempo de impresión para calcular el costo y el precio.'
        : missingMaterial
          ? 'Ingresa los gramos de material para calcular el costo y el precio.'
          : '';

  function updateConfig(patch) {
    setConfig((prev) => ({ ...prev, ...patch }));
  }

  function updateFilament(index, patch) {
    setConfig((prev) => ({
      ...prev,
      filaments: prev.filaments.map((line, i) => (i === index ? { ...line, ...patch } : line)),
    }));
  }

  function handleSpoolChange(index, spoolId) {
    const spool = filaments.find((f) => f.id === spoolId);
    if (!spool) return;
    updateFilament(index, {
      filamentId: spool.id,
      label: spool.name,
      color: spool.color,
      pricePerKg: spool.pricePerKg,
    });
  }

  function addFilamentLine() {
    const spool = filaments[config.filaments.length % Math.max(1, filaments.length)] || filaments[0] || null;
    setConfig((prev) => ({
      ...prev,
      filaments: [
        ...prev.filaments,
        {
          id: uid('fl'),
          filamentId: spool?.id || '',
          label: spool?.name || 'PLA',
          color: spool?.color || '#10B981',
          grams: 20,
          pricePerKg: spool?.pricePerKg ?? 20,
        },
      ],
    }));
  }

  function removeFilamentLine(index) {
    setConfig((prev) => (prev.filaments.length > 1 ? { ...prev, filaments: prev.filaments.filter((_, i) => i !== index) } : prev));
  }

  function applyProfile(profile, meta = {}) {
    setConfig((prev) => applyProfileToConfig(prev, profile, meta, filaments));
    if (meta.title) {
      setName(meta.title);
      setConfig((prev) => ({ ...prev, modelName: meta.title }));
    }
  }

  async function handleExtractLink() {
    const cleanUrl = sourceUrl.trim();
    if (!cleanUrl) {
      setImportStatus({ kind: 'warn', message: 'Pega primero un enlace de MakerWorld, Printables u otra página del modelo.' });
      return;
    }
    setIsExtracting(true);
    setImportStatus(null);
    setExtractedModel(null);
    try {
      const res = await fetch(`/api/extract?url=${encodeURIComponent(cleanUrl)}`);
      const data = await res.json();
      if (!data?.ok) {
        setImportStatus({
          kind: data?.blocked ? 'warn' : 'err',
          blocked: Boolean(data?.blocked),
          message: data?.message || 'No se pudieron leer los datos de este enlace.',
        });
        return;
      }
      setExtractedModel(data);
      const selected =
        data.profiles?.find((p) => Number(p.id) === Number(data.selectedProfileId)) || data.profiles?.[0] || null;
      if (selected) {
        applyProfile(selected, {
          title: data.title,
          url: data.url || cleanUrl,
          source: data.source,
          license: data.license,
          coverUrl: selected.cover || data.coverUrl,
        });
        setImportStatus({
          kind: data.partial ? 'warn' : 'ok',
          message:
            data.message ||
            `Listo: ${selected.grams.toFixed(1)} g · ${formatDuration(selected.seconds)} extraídos de ${data.source}.`,
        });
      } else {
        if (data.title) {
          setName(data.title);
          setManualMode(true);
        }
        updateConfig({
          sourceUrl: data.url || cleanUrl,
          ...(data.coverUrl ? { coverUrl: data.coverUrl } : {}),
          ...(data.license ? { license: data.license } : {}),
        });
        setImportStatus({
          kind: 'warn',
          blocked: true,
          message: data.message || 'Se obtuvo el título, pero no los gramos/tiempo. Ingrésalos manualmente o sube el .3mf.',
        });
      }
    } catch {
      setImportStatus({
        kind: 'warn',
        blocked: true,
        message: 'Sin conexión al extractor de enlaces. Puedes abrir un archivo .3mf o pegar el texto de la ficha.',
      });
    } finally {
      setIsExtracting(false);
    }
  }

  async function handleFile(file) {
    if (!file) return;
    setImportStatus(null);
    try {
      const parsed = await parseThreeMfFile(file);
      if (!parsed.ok) throw new Error('No se encontraron datos de peso o tiempo dentro de este archivo.');
      const model = {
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
      setExtractedModel(model);
      applyProfile(model.profiles[0], {
        title: parsed.title,
        source: parsed.source,
        coverUrl: parsed.coverUrl,
        platesCount: parsed.platesCount,
      });
      setImportStatus({
        kind: 'ok',
        message: `Leído de ${file.name}: ${parsed.grams.toFixed(1)} g · ${formatDuration(parsed.seconds)} (${parsed.platesCount} placa${parsed.platesCount > 1 ? 's' : ''}).`,
      });
    } catch (err) {
      setImportStatus({ kind: 'err', message: err?.message || 'No se pudo leer el archivo.' });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function handleParsePaste() {
    const parsed = parsePastedText(pasteText);
    if (!parsed) {
      setImportStatus({
        kind: 'warn',
        message: 'No detectamos gramos ni tiempo en el texto. Prueba incluir ej. "2 h 15 min" o "65 g".',
      });
      return;
    }
    const model = {
      ok: true,
      source: 'texto',
      title: parsed.title || name || defaultName,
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
    setExtractedModel(model);
    applyProfile(model.profiles[0], {
      title: parsed.title || name || defaultName,
      source: 'texto',
      platesCount: parsed.platesCount,
    });
    setImportStatus({
      kind: 'ok',
      message: `Detectado: ${parsed.grams.toFixed(1)} g · ${formatDuration(parsed.seconds)}. Revisa el material y listo.`,
    });
  }

  function handleProfileSelect(profileId) {
    const profile = extractedModel?.profiles?.find((p) => Number(p.id) === Number(profileId));
    if (!profile) return;
    setExtractedModel((prev) => ({ ...prev, selectedProfileId: profile.id }));
    applyProfile(profile, {
      title: extractedModel.title,
      url: extractedModel.url,
      source: extractedModel.source,
      license: extractedModel.license,
      coverUrl: profile.cover || extractedModel.coverUrl,
    });
    setImportStatus({
      kind: 'ok',
      message: `Perfil cambiado: ${profile.grams.toFixed(1)} g · ${formatDuration(profile.seconds)}.`,
    });
  }

  function toggleServiceOption(id, setter) {
    setter((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]));
  }

  function handleSave() {
    if (!Number.isFinite(Number(quantity)) || Number(quantity) < 1) return;
    if (!calc.isReady) return;
    const finalName = (name || defaultName || 'Producto').trim() || 'Producto';
    const record = buildItemRecord({
      id: item?.id,
      name: finalName,
      quantity,
      config: { ...effectiveConfig, modelName: finalName },
      printers,
      brand,
      priceOverride: overrideValue,
    });
    onSave(record);
    pushToast(item ? 'Producto actualizado' : 'Producto agregado a la cotización');
    onClose();
  }

  const footer = (
    <div className="item-editor-footer">
      <div className="item-live-summary">
        <div>
          <small>Costo / u.</small>
          <strong>{money(finalCalc.unitBaseCost)}</strong>
        </div>
        <div>
          <small>{overrideValue !== null ? 'Precio manual / u.' : 'Precio / u.'}</small>
          <strong className="accent-text">{money(finalCalc.unitFinalPrice)}</strong>
        </div>
        <div>
          <small>Total ×{finalCalc.qty}</small>
          <strong>{money(finalCalc.totalFinalPrice)}</strong>
        </div>
        <div className="hide-xs">
          <small>Ganancia</small>
          <strong className="green-text">
            {money(finalCalc.totalProfit)} · {finalCalc.effectiveMarginPct.toFixed(0)}%
          </strong>
        </div>
      </div>
      <div className="item-editor-actions">
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          onClick={handleSave}
          disabled={!showProduct || !calc.isReady || priceOverrideInvalid}
          title={priceOverrideInvalid ? 'El precio manual no es válido.' : !calc.isReady ? readinessMessage : undefined}
        >
          {item ? 'Guardar cambios' : 'Agregar a la cotización'}
        </Button>
      </div>
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={item ? 'Ajustar producto' : 'Agregar producto'}
      subtitle={
        item
          ? 'Cambia solo lo que necesites; el resto ya está calculado.'
          : 'Pega el enlace o sube el archivo: el nombre, gramos, tiempo y precio se completan solos.'
      }
      size="lg"
      footer={footer}
      className="item-editor-modal"
    >
      <div className="item-editor">
        {showQuickImport ? (
          <section className="form-card quick-import-card">
            <div className="form-card-head">
              <span className="form-card-icon">
                <Sparkles size={18} aria-hidden="true" />
              </span>
              <div>
                <h3>Autocompletar</h3>
                <p>Título, material, gramos y tiempo se toman de la página o del archivo.</p>
              </div>
            </div>
            <Segmented
              ariaLabel="Método para autocompletar"
              size="sm"
              value={importMode}
              onChange={(mode) => {
                setImportMode(mode);
                setImportStatus(null);
              }}
              options={[
                { value: 'link', label: 'Enlace', icon: Link2 },
                { value: 'file', label: '.3mf', icon: FileBox },
                { value: 'paste', label: 'Pegar', icon: ClipboardPaste },
              ]}
            />
            <div className="import-body">
              {importMode === 'link' ? (
                <form
                  className="inline-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleExtractLink();
                  }}
                >
                  <input
                    className="input"
                    type="url"
                    inputMode="url"
                    placeholder="https://makerworld.com/en/models/..."
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    aria-label="Enlace del modelo 3D"
                    data-autofocus
                  />
                  <Button type="submit" variant="primary" icon={Sparkles} loading={isExtracting} aria-label="Extraer datos del modelo">
                    {isExtracting ? 'Leyendo' : 'Extraer'}
                  </Button>
                </form>
              ) : null}
              {importMode === 'file' ? (
                <label className="dropzone dropzone-sm" htmlFor="item-3mf-file">
                  <FileBox size={22} aria-hidden="true" />
                  <span>
                    <strong>Subir archivo .3mf o .gcode</strong>
                    <small>Se lee en tu dispositivo, sin subirlo a ningún servidor.</small>
                  </span>
                  <input
                    ref={fileInputRef}
                    id="item-3mf-file"
                    type="file"
                    accept=".3mf,.gcode,.gco"
                    className="sr-only"
                    onChange={(e) => handleFile(e.target.files?.[0])}
                  />
                </label>
              ) : null}
              {importMode === 'paste' ? (
                <div className="paste-box">
                  <textarea
                    className="textarea"
                    rows={3}
                    placeholder={'Pega el resumen de Bambu Handy o MakerWorld. Ejemplo:\nSoporte de auriculares · 2 h 35 min · 84.5 g · PLA Matte · 2 placas'}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    aria-label="Texto resumen del modelo"
                  />
                  <Button variant="secondary" icon={Sparkles} onClick={handleParsePaste}>
                    Detectar gramos y tiempo
                  </Button>
                </div>
              ) : null}
              {importStatus ? (
                <div className={`import-alert import-alert-${importStatus.kind}`} role="status">
                  {importStatus.kind === 'ok' ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
                  <div>
                    <span>{importStatus.message}</span>
                    {importStatus.blocked ? (
                      <div className="import-alert-actions">
                        <button type="button" onClick={() => { setImportMode('file'); setImportStatus(null); }}>
                          Abrir archivo .3mf
                        </button>
                        <button type="button" onClick={() => { setImportMode('paste'); setImportStatus(null); }}>
                          Pegar texto
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {extractedModel?.ok ? (
                <div className="model-preview">
                  {extractedModel.coverUrl ? (
                    <img src={extractedModel.coverUrl} alt="" className="model-thumb" />
                  ) : (
                    <span className="model-thumb model-thumb-placeholder">
                      <Sparkles size={18} aria-hidden="true" />
                    </span>
                  )}
                  <div className="model-preview-copy">
                    <strong>{extractedModel.title}</strong>
                    <small>
                      {extractedModel.source}
                      {extractedModel.license ? ` · ${extractedModel.license}` : ''}
                    </small>
                  </div>
                  {extractedModel.profiles?.length > 1 ? (
                    <select
                      className="select model-profile-select"
                      value={extractedModel.selectedProfileId}
                      onChange={(e) => handleProfileSelect(e.target.value)}
                      aria-label="Perfil de impresión"
                    >
                      {extractedModel.profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title} · {Number(p.grams).toFixed(1)} g · {formatDuration(p.seconds)}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
              ) : null}
            </div>
            {!item && !showProduct ? (
              <button
                type="button"
                className="manual-link"
                onClick={() => {
                  setManualMode(true);
                  setShowAdvanced(true);
                  if (!name.trim()) setName(defaultName);
                  if (sourceUrl.trim()) updateConfig({ sourceUrl: sourceUrl.trim() });
                }}
              >
                Prefiero ingresar los datos manualmente
              </button>
            ) : null}
          </section>
        ) : null}

        {showProduct ? (
          <section className="form-card quick-product-card">
            <div className="quick-product-head">
              <span className="form-card-icon">
                <FileBox size={18} aria-hidden="true" />
              </span>
              <div>
                <small>Producto</small>
                <h3>{displayName}</h3>
                <p>El nombre se toma automáticamente; puedes cambiarlo en ajustes avanzados.</p>
                {designUrl ? (
                  <a
                    className="design-link quick-design-link"
                    href={designUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Abrir diseño original: ${designUrl}`}
                  >
                    <ExternalLink size={13} aria-hidden="true" />
                    Abrir diseño guardado
                  </a>
                ) : null}
              </div>
              {item ? (
                <button
                  type="button"
                  className="mini-link-btn"
                  onClick={() => {
                    setShowImport((v) => !v);
                    setExtractedModel(null);
                    setImportStatus(null);
                  }}
                >
                  {showImport ? 'Ocultar importación' : 'Reimportar datos'}
                </button>
              ) : null}
            </div>
            <div className="quick-product-grid">
              <label className="field" htmlFor="item-quantity">
                <span className="field-label">Cantidad</span>
                <span className="input-suffix-wrap">
                  <input
                    id="item-quantity"
                    className="input"
                    type="number"
                    min="1"
                    step="1"
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Math.round(toNum(e.target.value, 1))))}
                  />
                  <span className="input-suffix">u.</span>
                </span>
              </label>
              <div className={`quick-price-box ${calc.isReady ? '' : 'is-pending'}`}>
                <small>Precio de venta por unidad</small>
                <strong>{money(finalCalc.unitFinalPrice)}</strong>
                <span>
                  {calc.isReady
                    ? `Total ${money(finalCalc.totalFinalPrice)} · ganancia ${finalCalc.effectiveMarginPct.toFixed(0)}%`
                    : 'Esperando datos para calcular'}
                </span>
              </div>
            </div>
            <div className="quick-facts">
              <span><Clock size={14} aria-hidden="true" /> {formatDuration(calc.totalHours * 3600)}</span>
              <span><Layers size={14} aria-hidden="true" /> {calc.totalGrams.toFixed(1)} g</span>
              <span><Printer size={14} aria-hidden="true" /> {calc.printer?.name || 'Impresora estándar'}</span>
            </div>
            {!calc.isReady ? (
              <div className="calc-pending-note" role="status">
                <AlertTriangle size={15} aria-hidden="true" />
                <span>{readinessMessage}</span>
              </div>
            ) : null}
          </section>
        ) : null}

        {showProduct ? (
          <section className={`form-card accordion-form ${showAdvanced ? 'open' : ''}`}>
            <button type="button" className="accordion-form-trigger" onClick={() => setShowAdvanced((v) => !v)} aria-expanded={showAdvanced}>
              <span className="form-card-title">
                <span className="form-card-icon">
                  <SlidersHorizontal size={18} aria-hidden="true" />
                </span>
                <span>
                  <strong>Ajustes avanzados</strong>
                  <small>Nombre, tiempo, material, impresora, extras y precio · opcional</small>
                </span>
              </span>
              <ChevronDown size={19} className="accordion-chevron" aria-hidden="true" />
            </button>
            {showAdvanced ? (
              <div className="accordion-form-body">
                <div className="form-grid form-grid-2">
                  <label className="field form-span-2">
                    <span className="field-label">Nombre del producto</span>
                    <input
                      className="input"
                      type="text"
                      placeholder={defaultName}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <label className="field form-span-2">
                    <span className="field-label">Link de referencia del diseño</span>
                    <input
                      className="input"
                      type="url"
                      inputMode="url"
                      placeholder="https://makerworld.com/en/models/..."
                      value={config.sourceUrl || ''}
                      onChange={(e) => updateConfig({ sourceUrl: e.target.value })}
                    />
                    <span className="field-hint">
                      Se guarda con el producto para abrirlo cuando vayas a imprimir. También puedes pegarlo aquí manualmente.
                    </span>
                  </label>
                </div>
                <div className="form-divider" />
                <div className="filament-lines">
                  {config.filaments.map((line, idx) => (
                    <div className="filament-line" key={line.id || idx}>
                      <div className="filament-line-main">
                        <span className="color-dot" style={{ background: line.color || '#10B981' }} aria-hidden="true" />
                        <select
                          className="select"
                          value={line.filamentId || ''}
                          onChange={(e) => handleSpoolChange(idx, e.target.value)}
                          aria-label={`Material de la línea ${idx + 1}`}
                        >
                          {!filaments.some((sp) => sp.id === line.filamentId) ? (
                            <option value="">{line.label || 'Material'}</option>
                          ) : null}
                          {filaments.map((sp) => (
                            <option key={sp.id} value={sp.id}>
                              {sp.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <label className="mini-input">
                        <input
                          className="input"
                          type="number"
                          min="0"
                          step="0.1"
                          value={line.grams}
                          onChange={(e) => updateFilament(idx, { grams: toNum(e.target.value, 0) })}
                          aria-label={`Gramos de la línea ${idx + 1}`}
                        />
                        <span>g</span>
                      </label>
                      <span className="filament-line-rate">{money(line.pricePerKg)}/kg</span>
                      <IconButton
                        label="Quitar filamento"
                        variant="danger"
                        onClick={() => removeFilamentLine(idx)}
                        disabled={config.filaments.length <= 1}
                      >
                        <Trash2 size={16} />
                      </IconButton>
                    </div>
                  ))}
                </div>
                <button type="button" className="add-line-btn" onClick={addFilamentLine}>
                  <Plus size={16} aria-hidden="true" /> Añadir otro color o material
                </button>

                <div className="form-divider" />

                <div className="form-grid form-grid-3">
                  <label className="field">
                    <span className="field-label"><Clock size={14} aria-hidden="true" /> Horas</span>
                    <span className="input-suffix-wrap">
                      <input
                        className="input"
                        type="number"
                        min="0"
                        step="1"
                        value={config.hours}
                        onChange={(e) => updateConfig({ hours: Math.max(0, toNum(e.target.value, 0)) })}
                      />
                      <span className="input-suffix">h</span>
                    </span>
                  </label>
                  <label className="field">
                    <span className="field-label">Minutos</span>
                    <span className="input-suffix-wrap">
                      <input
                        className="input"
                        type="number"
                        min="0"
                        max="59"
                        step="1"
                        value={config.minutes}
                        onChange={(e) => updateConfig({ minutes: Math.max(0, toNum(e.target.value, 0)) })}
                      />
                      <span className="input-suffix">min</span>
                    </span>
                  </label>
                  <label className="field">
                    <span className="field-label"><Printer size={14} aria-hidden="true" /> Impresora</span>
                    <select
                      className="select"
                      value={config.printerId}
                      onChange={(e) => updateConfig({ printerId: e.target.value })}
                    >
                      {printers.map((printer) => (
                        <option key={printer.id} value={printer.id}>
                          {printer.name} · {money(getPrinterHourlyRates(printer, brand.defaultElectricityRate).totalPerHr)}/h
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="form-hint">
                  Costo de máquina: {money(hourly.totalPerHr)}/h (luz {money(hourly.electricityPerHr)} + desgaste{' '}
                  {money(hourly.depreciationPerHr)} + mant. {money(hourly.maintenancePerHr)}).
                </p>

                <div className="form-divider" />

                <div className="service-selector">
                  <div className="service-selector-head">
                    <div>
                      <h4>Empaques y acabados</h4>
                      <p>Elige opciones de la lista de Ajustes. Su costo se suma automáticamente al producto.</p>
                    </div>
                  </div>

                  <div className="service-pick-group">
                    <div className="service-pick-group-head">
                      <span className="field-label">Empaques / extras</span>
                      <small>{packageOptionTotal > 0 ? `+${money(packageOptionTotal)}` : 'Opcional'}</small>
                    </div>
                    {packageOptions.length ? (
                      <div className="service-pick-grid" role="group" aria-label="Empaques y extras">
                        {packageOptions.map((option) => {
                          const selected = packageIds.includes(option.id);
                          return (
                            <button
                              key={option.id}
                              type="button"
                              className={`service-pick ${selected ? 'active' : ''}`}
                              aria-pressed={selected}
                              onClick={() => toggleServiceOption(option.id, setPackageIds)}
                            >
                              <span className="service-pick-check" aria-hidden="true">
                                {selected ? <Check size={13} /> : null}
                              </span>
                              <span className="service-pick-copy">
                                <strong>{option.name}</strong>
                                <small>{money(option.cost)}</small>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="service-pick-empty">No hay empaques configurados. Añádelos en Ajustes → Empaques y post-procesos.</p>
                    )}
                  </div>

                  <div className="service-pick-group">
                    <div className="service-pick-group-head">
                      <span className="field-label">Post-procesos / acabados</span>
                      <small>{postProcessTotal > 0 ? `+${money(postProcessTotal)}` : 'Opcional'}</small>
                    </div>
                    {postProcessOptions.length ? (
                      <div className="service-pick-grid" role="group" aria-label="Post-procesos y acabados">
                        {postProcessOptions.map((option) => {
                          const selected = postProcessIds.includes(option.id);
                          return (
                            <button
                              key={option.id}
                              type="button"
                              className={`service-pick ${selected ? 'active' : ''}`}
                              aria-pressed={selected}
                              onClick={() => toggleServiceOption(option.id, setPostProcessIds)}
                            >
                              <span className="service-pick-check" aria-hidden="true">
                                {selected ? <Check size={13} /> : null}
                              </span>
                              <span className="service-pick-copy">
                                <strong>{option.name}</strong>
                                <small>{money(option.cost)}</small>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="service-pick-empty">No hay acabados configurados. Añádelos en Ajustes → Empaques y post-procesos.</p>
                    )}
                  </div>

                  {legacyExtrasCost > 0 ? (
                    <div className="service-legacy-row">
                      <span>
                        Extras heredados de una cotización anterior <strong>{money(legacyExtrasCost)}</strong>. Se
                        conservan hasta que los quites.
                      </span>
                      <button type="button" className="mini-link-btn" onClick={() => setLegacyExtrasCost(0)}>
                        Quitar
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="form-divider" />

                <div className="price-override-block">
                  <div className="price-override-head">
                    <div>
                      <h4>Precio final</h4>
                      <p>
                        El precio automático usa los costos y la ganancia de Ajustes. Puedes fijar un precio final por
                        unidad si hace falta.
                      </p>
                    </div>
                    <span className="pill-readout">Sugerido {money(calc.unitFinalPrice)}</span>
                  </div>
                  <label className="field" htmlFor="price-override">
                    <span className="field-label">Precio final manual por unidad (opcional)</span>
                    <div className="price-override-row">
                      <span className="input-prefix-wrap">
                        <span className="input-prefix">{getCurrencyMeta(brand.workingCurrency || 'EUR').symbol}</span>
                        <input
                          id="price-override"
                          className={`input ${priceOverrideInvalid ? 'is-invalid' : ''}`}
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder={`Automático: ${money(calc.unitFinalPrice)}`}
                          value={priceOverride}
                          onChange={(e) => setPriceOverride(e.target.value)}
                        />
                      </span>
                      {priceOverride.trim() !== '' ? (
                        <Button type="button" variant="ghost" size="sm" onClick={() => setPriceOverride('')}>
                          Usar automático
                        </Button>
                      ) : null}
                    </div>
                    <span className="field-hint">
                      Déjalo vacío para calcularlo automáticamente. El descuento general de la cotización se aplica al
                      total.
                    </span>
                  </label>
                  {priceOverrideInvalid ? (
                    <p className="form-error-inline">Escribe un precio válido mayor o igual a cero.</p>
                  ) : null}
                </div>

                <div className="form-divider" />

                <label className="field">
                  <span className="field-label">Detalle incluido (visible en la cotización)</span>
                  <input
                    className="input"
                    type="text"
                    placeholder="Ej. Incluye imanes, argolla y caja de regalo"
                    value={config.extrasNote}
                    onChange={(e) => updateConfig({ extrasNote: e.target.value })}
                  />
                </label>

                <p className="form-hint muted">
                  Luz, mano de obra, tiempo activo, purga, reserva por fallo, redondeo, precio mínimo y ganancia base se
                  usan desde Ajustes. Los pedidos ya guardados conservan su cálculo hasta que edites el producto.
                </p>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </Modal>
  );
}
