import { useState } from 'react';
import {
  Boxes,
  Clock,
  Pencil,
  Plus,
  Printer,
  ShoppingBag,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../context/AppProvider.jsx';
import { Badge, Button, ConfirmDialog, IconButton, Modal, Segmented } from '../components/ui.jsx';
import { formatMoney, getPrinterHourlyRates } from '../js/calculator.js';
import { getCurrencyMeta } from '../js/currency.js';

const FILAMENT_TYPES = ['PLA', 'PLA+', 'PETG', 'ABS', 'ASA', 'TPU', 'PLA-CF', 'PETG-CF', 'PA', 'PC', 'Resina'];

const EMPTY_FILAMENT = { id: '', name: '', type: 'PLA', color: '#10B981', pricePerKg: 22, spoolGrams: 1000, publicVisible: true };
const EMPTY_PRINTER = { id: '', name: '', watts: 150, price: 450, lifeHours: 3500, maintenancePerHour: 0.08 };

function num(v, fallback = 0) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

export default function CatalogPage() {
  const {
    filaments,
    printers,
    brand,
    upsertFilament,
    removeFilament,
    upsertPrinter,
    removePrinter,
    pushToast,
  } = useApp();
  const [tab, setTab] = useState('filamentos');
  const money = (value) => formatMoney(value, brand.workingCurrency || 'EUR');
  const currencySymbol = getCurrencyMeta(brand.workingCurrency || 'EUR').symbol;
  const [filamentModal, setFilamentModal] = useState({ open: false, form: EMPTY_FILAMENT });
  const [printerModal, setPrinterModal] = useState({ open: false, form: EMPTY_PRINTER });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  function openFilament(item = null) {
    setFormError('');
    setFilamentModal({ open: true, form: item ? { ...EMPTY_FILAMENT, ...item, publicVisible: item.publicVisible !== false } : { ...EMPTY_FILAMENT, color: '#10B981' } });
  }

  function openPrinter(item = null) {
    setFormError('');
    setPrinterModal({ open: true, form: item ? { ...item } : { ...EMPTY_PRINTER } });
  }

  async function saveFilament(event) {
    event.preventDefault();
    const form = filamentModal.form;
    if (!form.name.trim()) {
      setFormError('Escribe un nombre para el filamento.');
      return;
    }
    if (num(form.pricePerKg, -1) < 0 || num(form.spoolGrams, 0) <= 0) {
      setFormError('Revisa el precio y el peso de la bobina.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await upsertFilament({
        ...form,
        name: form.name.trim(),
        pricePerKg: num(form.pricePerKg, 0),
        spoolGrams: Math.max(1, num(form.spoolGrams, 1000)),
      });
      pushToast(form.id ? 'Filamento actualizado' : 'Filamento agregado al catálogo');
      setFilamentModal({ open: false, form: EMPTY_FILAMENT });
    } catch (err) {
      setFormError(err?.message || 'No se pudo guardar el filamento.');
    } finally {
      setSaving(false);
    }
  }

  async function savePrinter(event) {
    event.preventDefault();
    const form = printerModal.form;
    if (!form.name.trim()) {
      setFormError('Escribe un nombre para la impresora.');
      return;
    }
    if (num(form.price, -1) < 0 || num(form.lifeHours, 0) <= 0 || num(form.watts, -1) < 0 || num(form.maintenancePerHour, -1) < 0) {
      setFormError('Revisa el consumo, precio, vida útil y mantenimiento.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await upsertPrinter({
        ...form,
        name: form.name.trim(),
        watts: num(form.watts, 0),
        price: num(form.price, 0),
        lifeHours: Math.max(1, num(form.lifeHours, 3500)),
        maintenancePerHour: num(form.maintenancePerHour, 0),
      });
      pushToast(form.id ? 'Impresora actualizada' : 'Impresora agregada al catálogo');
      setPrinterModal({ open: false, form: EMPTY_PRINTER });
    } catch (err) {
      setFormError(err?.message || 'No se pudo guardar la impresora.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      if (toDelete.type === 'filamento') {
        await removeFilament(toDelete.id);
        pushToast('Filamento eliminado');
      } else {
        await removePrinter(toDelete.id);
        pushToast('Impresora eliminada');
      }
      setToDelete(null);
    } catch (err) {
      pushToast(err?.message || 'No se pudo eliminar el elemento.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  const filamentForm = filamentModal.form;
  const printerForm = printerModal.form;
  const printerPreviewRates = getPrinterHourlyRates(printerForm, brand.defaultElectricityRate);
  const filamentSpoolPrice = (num(filamentForm.pricePerKg, 0) * Math.max(1, num(filamentForm.spoolGrams, 1000))) / 1000;

  return (
    <div className="page page-catalog">
      <header className="page-head">
        <div>
          <span className="eyebrow">Materiales y equipos</span>
          <h1>Catálogo</h1>
          <p>Tus filamentos e impresoras alimentan el cálculo de cada producto.</p>
        </div>
        <Button
          variant="primary"
          icon={Plus}
          onClick={() => (tab === 'filamentos' ? openFilament() : openPrinter())}
          className="desktop-action"
        >
          {tab === 'filamentos' ? 'Nuevo filamento' : 'Nueva impresora'}
        </Button>
      </header>

      <div className="catalog-toolbar">
        <Segmented
          ariaLabel="Sección del catálogo"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'filamentos', label: 'Filamentos', icon: Boxes, count: filaments.length },
            { value: 'impresoras', label: 'Impresoras', icon: Printer, count: printers.length },
          ]}
        />
        <Button
          variant="primary"
          icon={Plus}
          onClick={() => (tab === 'filamentos' ? openFilament() : openPrinter())}
          className="mobile-add-btn"
          size="sm"
        >
          {tab === 'filamentos' ? 'Filamento' : 'Impresora'}
        </Button>
      </div>

      {tab === 'filamentos' ? (
        <div className="catalog-grid">
          {filaments.map((sp) => {
            const perGram = (Number(sp.pricePerKg) || 0) / Math.max(1, Number(sp.spoolGrams) || 1000);
            return (
              <article key={sp.id} className="catalog-card">
                <div className="catalog-card-top">
                  <span
                    className="spool-swatch"
                    style={{ background: `radial-gradient(circle at 35% 30%, #ffffff66, transparent 45%), ${sp.color || '#10B981'}` }}
                    aria-hidden="true"
                  />
                  <div className="catalog-card-copy">
                    <h3>{sp.name}</h3>
                    <Badge tone="neutral">{sp.type}</Badge>{' '}
                    <Badge tone={sp.publicVisible === false ? 'muted' : 'green'}>{sp.publicVisible === false ? 'Oculto al cliente' : 'Visible en portal'}</Badge>
                  </div>
                  <div className="catalog-card-actions">
                    <IconButton label={`Editar ${sp.name}`} onClick={() => openFilament(sp)}>
                      <Pencil size={16} />
                    </IconButton>
                    <IconButton
                      label={`Eliminar ${sp.name}`}
                      variant="danger"
                      disabled={filaments.length <= 1}
                      onClick={() => setToDelete({ type: 'filamento', id: sp.id, name: sp.name })}
                    >
                      <Trash2 size={16} />
                    </IconButton>
                  </div>
                </div>
                <div className="catalog-price-row">
                  <div>
                    <small>Precio</small>
                    <strong>{money(sp.pricePerKg)}<span>/kg</span></strong>
                  </div>
                  <div>
                    <small>Costo por gramo</small>
                    <strong>${perGram.toFixed(3)}</strong>
                  </div>
                  <div>
                    <small>Bobina</small>
                    <strong>{Number(sp.spoolGrams) || 1000} g</strong>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="catalog-grid">
          {printers.map((p) => {
            const rates = getPrinterHourlyRates(p, brand.defaultElectricityRate);
            return (
              <article key={p.id} className="catalog-card">
                <div className="catalog-card-top">
                  <span className="catalog-machine-icon" aria-hidden="true">
                    <Printer size={24} />
                  </span>
                  <div className="catalog-card-copy">
                    <h3>{p.name}</h3>
                    <Badge tone="neutral">{p.watts} W</Badge>
                  </div>
                  <div className="catalog-card-actions">
                    <IconButton label={`Editar ${p.name}`} onClick={() => openPrinter(p)}>
                      <Pencil size={16} />
                    </IconButton>
                    <IconButton
                      label={`Eliminar ${p.name}`}
                      variant="danger"
                      disabled={printers.length <= 1}
                      onClick={() => setToDelete({ type: 'impresora', id: p.id, name: p.name })}
                    >
                      <Trash2 size={16} />
                    </IconButton>
                  </div>
                </div>
                <div className="printer-rate-hero">
                  <small>Costo de operación</small>
                  <strong>{money(rates.totalPerHr)}<span>/h</span></strong>
                </div>
                <div className="printer-rate-breakdown">
                  <span>
                    <TrendingUp size={14} aria-hidden="true" /> Desgaste <strong>{money(rates.depreciationPerHr)}/h</strong>
                  </span>
                  <span>
                    <Clock size={14} aria-hidden="true" /> Luz <strong>{money(rates.electricityPerHr)}/h</strong>
                  </span>
                  <span>
                    <ShoppingBag size={14} aria-hidden="true" /> Mant. <strong>{money(rates.maintenancePerHr)}/h</strong>
                  </span>
                </div>
                <div className="printer-meta">
                  <span>Equipo {money(p.price)}</span>
                  <span>Vida útil {Number(p.lifeHours).toLocaleString('es-VE')} h</span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={filamentModal.open}
        onClose={() => !saving && setFilamentModal({ open: false, form: EMPTY_FILAMENT })}
        title={filamentForm.id ? 'Editar filamento' : 'Nuevo filamento'}
        subtitle="El precio se usa en los productos nuevos y al editarlos."
        footer={
          <>
            <Button variant="ghost" onClick={() => setFilamentModal({ open: false, form: EMPTY_FILAMENT })} disabled={saving}>
              Cancelar
            </Button>
            <Button variant="primary" type="submit" form="filament-form" loading={saving}>
              Guardar filamento
            </Button>
          </>
        }
      >
        <form id="filament-form" onSubmit={saveFilament} className="form-grid form-grid-2">
          {formError ? (
            <div className="form-error form-span-2" role="alert">
              {formError}
            </div>
          ) : null}
          <label className="field form-span-2">
            <span className="field-label">Nombre</span>
            <input
              className="input"
              type="text"
              required
              placeholder="Ej. PLA Mate Negro"
              value={filamentForm.name}
              onChange={(e) => setFilamentModal((prev) => ({ ...prev, form: { ...prev.form, name: e.target.value } }))}
              data-autofocus
            />
          </label>
          <label className="field">
            <span className="field-label">Tipo de material</span>
            <select
              className="select"
              value={filamentForm.type}
              onChange={(e) => setFilamentModal((prev) => ({ ...prev, form: { ...prev.form, type: e.target.value } }))}
            >
              {FILAMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
              {!FILAMENT_TYPES.includes(filamentForm.type) ? <option value={filamentForm.type}>{filamentForm.type}</option> : null}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Color</span>
            <span className="color-field">
              <input
                className="input color-input"
                type="color"
                value={filamentForm.color}
                onChange={(e) => setFilamentModal((prev) => ({ ...prev, form: { ...prev.form, color: e.target.value } }))}
              />
              <span>{filamentForm.color}</span>
            </span>
          </label>
          <label className="field">
            <span className="field-label">Precio por kg</span>
            <span className="input-prefix-wrap">
              <span className="input-prefix">{currencySymbol}</span>
              <input
                className="input"
                type="number"
                min="0"
                step="0.5"
                required
                value={filamentForm.pricePerKg}
                onChange={(e) => setFilamentModal((prev) => ({ ...prev, form: { ...prev.form, pricePerKg: e.target.value } }))}
              />
            </span>
            <span className="field-hint">Equivale a {money(filamentSpoolPrice)} por bobina de {num(filamentForm.spoolGrams, 1000)} g.</span>
          </label>
          <label className="field">
            <span className="field-label">Peso de la bobina</span>
            <span className="input-suffix-wrap">
              <input
                className="input"
                type="number"
                min="100"
                step="50"
                required
                value={filamentForm.spoolGrams}
                onChange={(e) => setFilamentModal((prev) => ({ ...prev, form: { ...prev.form, spoolGrams: e.target.value } }))}
              />
              <span className="input-suffix">g</span>
            </span>
          </label>
          <label className="field form-span-2 checkbox-field" htmlFor="sp-public">
            <input
              id="sp-public"
              type="checkbox"
              checked={filamentForm.publicVisible !== false}
              onChange={(e) => setFilamentModal((prev) => ({ ...prev, form: { ...prev.form, publicVisible: e.target.checked } }))}
            />
            <span>
              <strong>Visible en el portal de clientes</strong>
              <small>El cliente verá nombre, tipo y color. Nunca el precio interno del filamento.</small>
            </span>
          </label>
        </form>
      </Modal>

      <Modal
        open={printerModal.open}
        onClose={() => !saving && setPrinterModal({ open: false, form: EMPTY_PRINTER })}
        title={printerForm.id ? 'Editar impresora' : 'Nueva impresora'}
        subtitle="Estos datos calculan luz, desgaste y mantenimiento por hora."
        footer={
          <>
            <Button variant="ghost" onClick={() => setPrinterModal({ open: false, form: EMPTY_PRINTER })} disabled={saving}>
              Cancelar
            </Button>
            <Button variant="primary" type="submit" form="printer-form" loading={saving}>
              Guardar impresora
            </Button>
          </>
        }
      >
        <form id="printer-form" onSubmit={savePrinter} className="form-grid form-grid-2">
          {formError ? (
            <div className="form-error form-span-2" role="alert">
              {formError}
            </div>
          ) : null}
          <label className="field form-span-2">
            <span className="field-label">Nombre / modelo</span>
            <input
              className="input"
              type="text"
              required
              placeholder="Ej. Bambu Lab A1 Combo"
              value={printerForm.name}
              onChange={(e) => setPrinterModal((prev) => ({ ...prev, form: { ...prev.form, name: e.target.value } }))}
              data-autofocus
            />
          </label>
          <label className="field">
            <span className="field-label">Consumo medio</span>
            <span className="input-suffix-wrap">
              <input
                className="input"
                type="number"
                min="0"
                step="10"
                required
                value={printerForm.watts}
                onChange={(e) => setPrinterModal((prev) => ({ ...prev, form: { ...prev.form, watts: e.target.value } }))}
              />
              <span className="input-suffix">W</span>
            </span>
          </label>
          <label className="field">
            <span className="field-label">Precio del equipo</span>
            <span className="input-prefix-wrap">
              <span className="input-prefix">{currencySymbol}</span>
              <input
                className="input"
                type="number"
                min="0"
                step="10"
                required
                value={printerForm.price}
                onChange={(e) => setPrinterModal((prev) => ({ ...prev, form: { ...prev.form, price: e.target.value } }))}
              />
            </span>
          </label>
          <label className="field">
            <span className="field-label">Vida útil estimada</span>
            <span className="input-suffix-wrap">
              <input
                className="input"
                type="number"
                min="100"
                step="100"
                required
                value={printerForm.lifeHours}
                onChange={(e) => setPrinterModal((prev) => ({ ...prev, form: { ...prev.form, lifeHours: e.target.value } }))}
              />
              <span className="input-suffix">h</span>
            </span>
          </label>
          <label className="field">
            <span className="field-label">Mantenimiento</span>
            <span className="input-suffix-wrap">
              <input
                className="input"
                type="number"
                min="0"
                step="0.01"
                required
                value={printerForm.maintenancePerHour}
                onChange={(e) =>
                  setPrinterModal((prev) => ({ ...prev, form: { ...prev.form, maintenancePerHour: e.target.value } }))
                }
              />
              <span className="input-suffix">{currencySymbol}/h</span>
            </span>
          </label>
          <div className="form-preview-box form-span-2">
            <small>Vista previa del costo por hora</small>
            <strong>{money(printerPreviewRates.totalPerHr)}/h</strong>
            <span>
              Luz {money(printerPreviewRates.electricityPerHr)} · Desgaste{' '}
              {money(printerPreviewRates.depreciationPerHr)} · Mantenimiento{' '}
              {money(printerPreviewRates.maintenancePerHr)}
            </span>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={toDelete !== null}
        title={toDelete?.type === 'filamento' ? '¿Eliminar filamento?' : '¿Eliminar impresora?'}
        message={`Se eliminará "${toDelete?.name || ''}" del catálogo. Los pedidos ya guardados conservan sus precios y costos calculados.`}
        confirmLabel="Eliminar"
        tone="danger"
        loading={deleting}
        onCancel={() => setToDelete(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
