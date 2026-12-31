import { supabase } from './supabase.js';
import { DEFAULT_BRAND } from '../js/defaults.js';

function fail(context, error) {
  const message = error?.message || 'Error desconocido';
  const err = new Error(`${context}: ${message}`);
  err.cause = error;
  throw err;
}

function mapQuote(row) {
  const number = row.quote_number ?? row.order_number ?? null;
  return {
    id: row.id,
    quoteNumber: number,
    // Alias usado por las vistas de pedido (un pedido es una cotización aprobada).
    orderNumber: number,
    quoteStatus: row.quote_status || 'borrador',
    sentAt: row.sent_at || null,
    approvedAt: row.approved_at || null,
    rejectedAt: row.rejected_at || null,
    clientName: row.client_name || '',
    clientPhone: row.client_phone || '',
    title: row.title || '',
    notes: row.notes || '',
    productionStatus: row.production_status || 'por_hacer',
    paymentStatus: row.payment_status || 'por_cobrar',
    priority: row.priority || 'normal',
    dueDate: row.due_date || '',
    discountPct: Number(row.discount_pct) || 0,
    currency: row.currency || 'EUR',
    rateSource: row.rate_source || 'eur_bcv',
    initialRate: Number(row.initial_rate) || 0,
    lockedRate: row.locked_rate !== null && row.locked_rate !== undefined ? Number(row.locked_rate) : null,
    lockedRateSource: row.locked_rate_source || null,
    lockedRateAt: row.locked_rate_at || null,
    lockedTotalVes: row.locked_total_ves !== null && row.locked_total_ves !== undefined ? Number(row.locked_total_ves) : null,
    createdBy: row.created_by || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deliveredAt: row.delivered_at || null,
  };
}

function mapItem(row) {
  return {
    id: row.id,
    quoteId: row.quote_id ?? row.order_id,
    orderId: row.quote_id ?? row.order_id,
    position: row.position ?? 0,
    name: row.name || 'Producto',
    quantity: Number(row.quantity) || 1,
    config: row.config || {},
    summary: row.summary || {},
    priceOverride: row.price_override !== null && row.price_override !== undefined ? Number(row.price_override) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapFilament(row) {
  return {
    id: row.id,
    name: row.name || '',
    type: row.type || 'PLA',
    color: row.color || '#10B981',
    pricePerKg: Number(row.price_per_kg) || 0,
    spoolGrams: Number(row.spool_grams) || 1000,
    publicVisible: row.public_visible !== false,
  };
}

function mapPrinter(row) {
  return {
    id: row.id,
    name: row.name || '',
    watts: Number(row.watts) || 0,
    price: Number(row.price) || 0,
    lifeHours: Number(row.life_hours) || 3500,
    maintenancePerHour: Number(row.maintenance_per_hour) || 0,
  };
}

export async function fetchMembership(email) {
  const { data, error } = await supabase
    .from('app_members')
    .select('email, display_name, role, active')
    .eq('email', String(email || '').toLowerCase())
    .eq('active', true)
    .maybeSingle();
  if (error) fail('No se pudo verificar el acceso', error);
  return data
    ? { email: data.email, displayName: data.display_name || '', role: data.role || 'member' }
    : null;
}

export async function fetchWorkspace() {
  const [settingsRes, filamentsRes, printersRes, quotesRes, itemsRes, servicesRes] = await Promise.all([
    supabase.from('business_settings').select('brand, updated_at').eq('id', 1).maybeSingle(),
    supabase.from('filaments').select('*').order('created_at', { ascending: true }),
    supabase.from('printers').select('*').order('created_at', { ascending: true }),
    supabase.from('quotes').select('*').order('quote_number', { ascending: false }),
    supabase.from('quote_items').select('*').order('position', { ascending: true }),
    supabase.from('service_options').select('*').order('kind', { ascending: true }).order('sort_order', { ascending: true }),
  ]);

  if (settingsRes.error) fail('No se pudieron cargar los ajustes', settingsRes.error);
  if (filamentsRes.error) fail('No se pudo cargar el catálogo de filamentos', filamentsRes.error);
  if (printersRes.error) fail('No se pudo cargar el catálogo de impresoras', printersRes.error);
  if (quotesRes.error) fail('No se pudieron cargar las cotizaciones', quotesRes.error);
  if (itemsRes.error) fail('No se pudieron cargar los productos de las cotizaciones', itemsRes.error);
  if (servicesRes.error) fail('No se pudieron cargar empaques y post-procesos', servicesRes.error);

  const items = (itemsRes.data || []).map(mapItem);
  const itemsByQuote = new Map();
  for (const item of items) {
    if (!itemsByQuote.has(item.quoteId)) itemsByQuote.set(item.quoteId, []);
    itemsByQuote.get(item.quoteId).push(item);
  }
  for (const list of itemsByQuote.values()) list.sort((a, b) => a.position - b.position);

  const quotes = (quotesRes.data || []).map((row) => ({
    ...mapQuote(row),
    items: itemsByQuote.get(row.id) || [],
  }));

  const brand = { ...DEFAULT_BRAND, ...((settingsRes.data && settingsRes.data.brand) || {}) };
  if (brand.vesSource === 'bcv' || brand.vesSource === 'paralelo') brand.vesSource = 'eur_bcv';
  if (!['manual', 'eur_bcv', 'usd_bcv', 'usd_binance'].includes(brand.vesSource)) brand.vesSource = 'eur_bcv';
  if (!['EUR', 'USD'].includes(brand.workingCurrency)) {
    brand.workingCurrency = brand.vesSource === 'eur_bcv' ? 'EUR' : brand.vesSource === 'manual' ? 'EUR' : 'USD';
  }

  return {
    brand,
    filaments: (filamentsRes.data || []).map(mapFilament),
    printers: (printersRes.data || []).map(mapPrinter),
    quotes,
    items,
    serviceOptions: (servicesRes.data || []).map((r) => ({
      id: r.id,
      kind: r.kind,
      name: r.name,
      cost: Number(r.cost) || 0,
      active: r.active !== false,
      sortOrder: r.sort_order ?? 0,
    })),
  };
}

function quoteRow(quote, now) {
  const delivered = quote.productionStatus === 'entregado';
  const row = {
    client_name: (quote.clientName || '').trim(),
    client_phone: (quote.clientPhone || '').trim(),
    title: (quote.title || '').trim(),
    notes: (quote.notes || '').trim(),
    production_status: quote.productionStatus || 'por_hacer',
    payment_status: quote.paymentStatus || 'por_cobrar',
    priority: quote.priority || 'normal',
    due_date: quote.dueDate || null,
    discount_pct: Math.min(90, Math.max(0, Number(quote.discountPct) || 0)),
    delivered_at: delivered ? quote.deliveredAt || now : null,
  };
  if (quote.quoteStatus) {
    row.quote_status = quote.quoteStatus;
    if (quote.quoteStatus === 'borrador') {
      row.sent_at = null;
      row.approved_at = null;
      row.rejected_at = null;
    } else if (quote.quoteStatus === 'enviada') {
      row.sent_at = quote.sentAt || now;
      row.approved_at = null;
      row.rejected_at = null;
    } else if (quote.quoteStatus === 'aprobada') {
      row.approved_at = quote.approvedAt || now;
      row.rejected_at = null;
    } else if (quote.quoteStatus === 'rechazada') {
      row.rejected_at = quote.rejectedAt || now;
    }
  }
  if (quote.currency) row.currency = quote.currency;
  if (quote.rateSource) row.rate_source = quote.rateSource;
  if (quote.initialRate !== undefined && quote.initialRate !== null) row.initial_rate = Math.max(0, Number(quote.initialRate) || 0);
  if ('lockedRate' in quote) {
    row.locked_rate =
      quote.lockedRate === null || quote.lockedRate === '' ? null : Math.max(0, Number(quote.lockedRate) || 0) || null;
  }
  if ('lockedRateSource' in quote) row.locked_rate_source = quote.lockedRateSource || null;
  if ('lockedRateAt' in quote) row.locked_rate_at = quote.lockedRateAt || null;
  if ('lockedTotalVes' in quote) {
    row.locked_total_ves =
      quote.lockedTotalVes === null || quote.lockedTotalVes === ''
        ? null
        : Math.max(0, Number(quote.lockedTotalVes) || 0);
  }
  return row;
}

/**
 * Guarda una cotización (o un pedido ya aprobado) y sincroniza sus productos.
 * Los ítems nuevos usan UUID generados en el cliente para poder hacer upsert seguro.
 */
export async function saveQuote(quote, items, { isNew = false } = {}) {
  const now = new Date().toISOString();
  const id = quote.id || crypto.randomUUID();
  let savedQuote;

  if (isNew) {
    const { data, error } = await supabase
      .from('quotes')
      .insert({ id, quote_status: quote.quoteStatus || 'borrador', ...quoteRow(quote, now) })
      .select('*')
      .single();
    if (error) fail('No se pudo crear la cotización', error);
    savedQuote = data;
  } else {
    const { data, error } = await supabase
      .from('quotes')
      .update(quoteRow(quote, now))
      .eq('id', id)
      .select('*')
      .single();
    if (error) fail('No se pudo actualizar la cotización', error);
    savedQuote = data;
  }

  const itemRows = (items || []).map((item, index) => ({
    id: item.id || crypto.randomUUID(),
    quote_id: id,
    position: index,
    name: (item.name || 'Producto').trim() || 'Producto',
    quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
    config: item.config || {},
    summary: item.summary || {},
    price_override: item.priceOverride === null || item.priceOverride === undefined || item.priceOverride === ''
      ? null
      : Math.max(0, Number(item.priceOverride) || 0),
    updated_at: now,
  }));
  const keepIds = itemRows.map((row) => row.id);

  if (itemRows.length) {
    const { error } = await supabase.from('quote_items').upsert(itemRows, { onConflict: 'id' });
    if (error) {
      if (isNew) await supabase.from('quotes').delete().eq('id', id);
      fail('No se pudieron guardar los productos de la cotización', error);
    }
  }

  let cleanup = supabase.from('quote_items').delete().eq('quote_id', id);
  if (keepIds.length) cleanup = cleanup.not('id', 'in', `(${keepIds.join(',')})`);
  const { error: cleanupError } = await cleanup;
  if (cleanupError) fail('La cotización se guardó, pero no se pudieron limpiar productos eliminados', cleanupError);

  return mapQuote(savedQuote);
}

export async function patchQuote(id, patch) {
  const now = new Date().toISOString();
  const row = {};
  if ('productionStatus' in patch) {
    row.production_status = patch.productionStatus;
    row.delivered_at = patch.productionStatus === 'entregado' ? now : null;
  }
  if ('paymentStatus' in patch) row.payment_status = patch.paymentStatus;
  if ('priority' in patch) row.priority = patch.priority;
  if ('dueDate' in patch) row.due_date = patch.dueDate || null;
  if ('discountPct' in patch) row.discount_pct = Math.min(90, Math.max(0, Number(patch.discountPct) || 0));
  if ('clientName' in patch) row.client_name = String(patch.clientName || '').trim();
  if ('clientPhone' in patch) row.client_phone = String(patch.clientPhone || '').trim();
  if ('notes' in patch) row.notes = String(patch.notes || '').trim();
  if ('lockedRate' in patch) {
    row.locked_rate = patch.lockedRate === null || patch.lockedRate === '' ? null : Math.max(0, Number(patch.lockedRate) || 0);
  }
  if ('lockedRateSource' in patch) row.locked_rate_source = patch.lockedRateSource || null;
  if ('lockedRateAt' in patch) row.locked_rate_at = patch.lockedRateAt || null;
  if ('lockedTotalVes' in patch) {
    row.locked_total_ves = patch.lockedTotalVes === null || patch.lockedTotalVes === '' ? null : Math.max(0, Number(patch.lockedTotalVes) || 0);
  }
  if ('quoteStatus' in patch) {
    row.quote_status = patch.quoteStatus || 'borrador';
    if (row.quote_status === 'borrador') {
      row.sent_at = null;
      row.approved_at = null;
      row.rejected_at = null;
    } else if (row.quote_status === 'enviada') {
      row.sent_at = patch.sentAt || now;
    } else if (row.quote_status === 'aprobada') {
      row.approved_at = patch.approvedAt || now;
      row.rejected_at = null;
    } else if (row.quote_status === 'rechazada') {
      row.rejected_at = patch.rejectedAt || now;
    }
  }
  const { data, error } = await supabase
    .from('quotes')
    .update(row)
    .eq('id', id)
    .select('*')
    .single();
  if (error) fail('No se pudo actualizar la cotización', error);
  return mapQuote(data);
}

export async function deleteQuote(id) {
  const { error } = await supabase.from('quotes').delete().eq('id', id);
  if (error) fail('No se pudo eliminar la cotización', error);
}

export async function saveFilament(filament) {
  const row = {
    id: filament.id || `sp-${crypto.randomUUID().slice(0, 8)}`,
    name: (filament.name || '').trim(),
    type: filament.type || 'PLA',
    color: filament.color || '#10B981',
    price_per_kg: Math.max(0, Number(filament.pricePerKg) || 0),
    spool_grams: Math.max(1, Number(filament.spoolGrams) || 1000),
    public_visible: filament.publicVisible !== false,
  };
  const { data, error } = await supabase.from('filaments').upsert(row).select('*').single();
  if (error) fail('No se pudo guardar el filamento', error);
  return mapFilament(data);
}

export async function deleteFilament(id) {
  const { error } = await supabase.from('filaments').delete().eq('id', id);
  if (error) fail('No se pudo eliminar el filamento', error);
}

export async function savePrinter(printer) {
  const row = {
    id: printer.id || `pr-${crypto.randomUUID().slice(0, 8)}`,
    name: (printer.name || '').trim(),
    watts: Math.max(0, Number(printer.watts) || 0),
    price: Math.max(0, Number(printer.price) || 0),
    life_hours: Math.max(1, Number(printer.lifeHours) || 3500),
    maintenance_per_hour: Math.max(0, Number(printer.maintenancePerHour) || 0),
  };
  const { data, error } = await supabase.from('printers').upsert(row).select('*').single();
  if (error) fail('No se pudo guardar la impresora', error);
  return mapPrinter(data);
}

export async function deletePrinter(id) {
  const { error } = await supabase.from('printers').delete().eq('id', id);
  if (error) fail('No se pudo eliminar la impresora', error);
}

export async function saveBrand(brand) {
  const { error } = await supabase
    .from('business_settings')
    .upsert({ id: 1, brand, updated_at: new Date().toISOString() }, { onConflict: 'id' });
  if (error) fail('No se pudieron guardar los ajustes', error);
  return brand;
}

export async function saveServiceOption(option) {
  const row = {
    id: option.id || `${option.kind === 'postproceso' ? 'post' : 'empaque'}-${crypto.randomUUID().slice(0, 8)}`,
    kind: option.kind === 'postproceso' ? 'postproceso' : 'empaque',
    name: String(option.name || '').trim(),
    cost: Math.max(0, Number(option.cost) || 0),
    active: option.active !== false,
    sort_order: Math.max(0, Number(option.sortOrder) || 0),
  };
  const { data, error } = await supabase.from('service_options').upsert(row).select('*').single();
  if (error) fail('No se pudo guardar la opción', error);
  return {
    id: data.id,
    kind: data.kind,
    name: data.name,
    cost: Number(data.cost) || 0,
    active: data.active !== false,
    sortOrder: data.sort_order ?? 0,
  };
}

export async function deleteServiceOption(id) {
  const { error } = await supabase.from('service_options').delete().eq('id', id);
  if (error) fail('No se pudo eliminar la opción', error);
}

const round2 = (v) => Math.round(v * 100) / 100;
const round4 = (v) => Math.round(v * 10000) / 10000;

/**
 * Convierte los importes monetarios del catálogo y opciones de servicio
 * (filamentos, impresoras, empaques/postprocesos) por un factor de moneda.
 */
export async function convertCatalogAmounts(factor) {
  const f = Number(factor);
  if (!Number.isFinite(f) || f <= 0) throw new Error('Factor de conversión inválido');
  const [filRes, printRes, svcRes] = await Promise.all([
    supabase.from('filaments').select('id, price_per_kg'),
    supabase.from('printers').select('id, price, maintenance_per_hour'),
    supabase.from('service_options').select('id, cost'),
  ]);
  if (filRes.error) fail('No se pudo leer filamentos para convertir', filRes.error);
  if (printRes.error) fail('No se pudo leer impresoras para convertir', printRes.error);
  if (svcRes.error) fail('No se pudo leer empaques/postprocesos para convertir', svcRes.error);

  const operations = [
    ...(filRes.data || []).map((r) =>
      supabase.from('filaments').update({ price_per_kg: round2((Number(r.price_per_kg) || 0) * f) }).eq('id', r.id)
    ),
    ...(printRes.data || []).map((r) =>
      supabase
        .from('printers')
        .update({
          price: round2((Number(r.price) || 0) * f),
          maintenance_per_hour: round4((Number(r.maintenance_per_hour) || 0) * f),
        })
        .eq('id', r.id)
    ),
    ...(svcRes.data || []).map((r) =>
      supabase.from('service_options').update({ cost: round2((Number(r.cost) || 0) * f) }).eq('id', r.id)
    ),
  ];
  const results = await Promise.all(operations);
  const error = results.find((r) => r.error)?.error;
  if (error) fail('No se pudo convertir el catálogo', error);
}
