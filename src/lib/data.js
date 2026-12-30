import { supabase } from './supabase.js';
import { DEFAULT_BRAND } from '../js/defaults.js';

function fail(context, error) {
  const message = error?.message || 'Error desconocido';
  const err = new Error(`${context}: ${message}`);
  err.cause = error;
  throw err;
}

function mapOrder(row) {
  return {
    id: row.id,
    orderNumber: row.order_number,
    clientName: row.client_name || '',
    clientPhone: row.client_phone || '',
    title: row.title || '',
    notes: row.notes || '',
    productionStatus: row.production_status || 'por_hacer',
    paymentStatus: row.payment_status || 'por_cobrar',
    priority: row.priority || 'normal',
    dueDate: row.due_date || '',
    discountPct: Number(row.discount_pct) || 0,
    createdBy: row.created_by || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deliveredAt: row.delivered_at || null,
  };
}

function mapItem(row) {
  return {
    id: row.id,
    orderId: row.order_id,
    position: row.position ?? 0,
    name: row.name || 'Producto',
    quantity: Number(row.quantity) || 1,
    config: row.config || {},
    summary: row.summary || {},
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
  const [settingsRes, filamentsRes, printersRes, ordersRes, itemsRes] = await Promise.all([
    supabase.from('business_settings').select('brand, updated_at').eq('id', 1).maybeSingle(),
    supabase.from('filaments').select('*').order('created_at', { ascending: true }),
    supabase.from('printers').select('*').order('created_at', { ascending: true }),
    supabase.from('orders').select('*').order('order_number', { ascending: false }),
    supabase.from('order_items').select('*').order('position', { ascending: true }),
  ]);

  if (settingsRes.error) fail('No se pudieron cargar los ajustes', settingsRes.error);
  if (filamentsRes.error) fail('No se pudo cargar el catálogo de filamentos', filamentsRes.error);
  if (printersRes.error) fail('No se pudo cargar el catálogo de impresoras', printersRes.error);
  if (ordersRes.error) fail('No se pudieron cargar los pedidos', ordersRes.error);
  if (itemsRes.error) fail('No se pudieron cargar los productos de los pedidos', itemsRes.error);

  const items = (itemsRes.data || []).map(mapItem);
  const itemsByOrder = new Map();
  for (const item of items) {
    if (!itemsByOrder.has(item.orderId)) itemsByOrder.set(item.orderId, []);
    itemsByOrder.get(item.orderId).push(item);
  }
  for (const list of itemsByOrder.values()) list.sort((a, b) => a.position - b.position);

  const orders = (ordersRes.data || []).map((row) => ({
    ...mapOrder(row),
    items: itemsByOrder.get(row.id) || [],
  }));

  return {
    brand: { ...DEFAULT_BRAND, ...((settingsRes.data && settingsRes.data.brand) || {}) },
    filaments: (filamentsRes.data || []).map(mapFilament),
    printers: (printersRes.data || []).map(mapPrinter),
    orders,
    items,
  };
}

function orderRow(order) {
  const delivered = order.productionStatus === 'entregado';
  return {
    client_name: (order.clientName || '').trim(),
    client_phone: (order.clientPhone || '').trim(),
    title: (order.title || '').trim(),
    notes: (order.notes || '').trim(),
    production_status: order.productionStatus || 'por_hacer',
    payment_status: order.paymentStatus || 'por_cobrar',
    priority: order.priority || 'normal',
    due_date: order.dueDate || null,
    discount_pct: Math.min(90, Math.max(0, Number(order.discountPct) || 0)),
    delivered_at: delivered ? order.deliveredAt || new Date().toISOString() : null,
  };
}

/**
 * Guarda la cabecera del pedido y sincroniza sus productos.
 * Los ítems nuevos usan UUID generados en el cliente para poder hacer upsert seguro.
 */
export async function saveOrder(order, items, { isNew = false } = {}) {
  const now = new Date().toISOString();
  const id = order.id || crypto.randomUUID();
  let savedOrder;

  if (isNew) {
    const { data, error } = await supabase
      .from('orders')
      .insert({ id, ...orderRow(order) })
      .select('*')
      .single();
    if (error) fail('No se pudo crear el pedido', error);
    savedOrder = data;
  } else {
    const { data, error } = await supabase
      .from('orders')
      .update(orderRow(order))
      .eq('id', id)
      .select('*')
      .single();
    if (error) fail('No se pudo actualizar el pedido', error);
    savedOrder = data;
  }

  const itemRows = (items || []).map((item, index) => ({
    id: item.id || crypto.randomUUID(),
    order_id: id,
    position: index,
    name: (item.name || 'Producto').trim() || 'Producto',
    quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
    config: item.config || {},
    summary: item.summary || {},
    updated_at: now,
  }));
  const keepIds = itemRows.map((row) => row.id);

  if (itemRows.length) {
    const { error } = await supabase.from('order_items').upsert(itemRows, { onConflict: 'id' });
    if (error) {
      if (isNew) await supabase.from('orders').delete().eq('id', id);
      fail('No se pudieron guardar los productos del pedido', error);
    }
  }

  let cleanup = supabase.from('order_items').delete().eq('order_id', id);
  if (keepIds.length) cleanup = cleanup.not('id', 'in', `(${keepIds.join(',')})`);
  const { error: cleanupError } = await cleanup;
  if (cleanupError) fail('El pedido se guardó, pero no se pudieron limpiar productos eliminados', cleanupError);

  return mapOrder(savedOrder);
}

export async function patchOrder(id, patch) {
  const row = {};
  if ('productionStatus' in patch) {
    row.production_status = patch.productionStatus;
    row.delivered_at = patch.productionStatus === 'entregado' ? new Date().toISOString() : null;
  }
  if ('paymentStatus' in patch) row.payment_status = patch.paymentStatus;
  if ('priority' in patch) row.priority = patch.priority;
  if ('dueDate' in patch) row.due_date = patch.dueDate || null;
  if ('discountPct' in patch) row.discount_pct = Math.min(90, Math.max(0, Number(patch.discountPct) || 0));
  const { data, error } = await supabase
    .from('orders')
    .update(row)
    .eq('id', id)
    .select('*')
    .single();
  if (error) fail('No se pudo actualizar el pedido', error);
  return mapOrder(data);
}

export async function deleteOrder(id) {
  const { error } = await supabase.from('orders').delete().eq('id', id);
  if (error) fail('No se pudo eliminar el pedido', error);
}

export async function saveFilament(filament) {
  const row = {
    id: filament.id || `sp-${crypto.randomUUID().slice(0, 8)}`,
    name: (filament.name || '').trim(),
    type: filament.type || 'PLA',
    color: filament.color || '#10B981',
    price_per_kg: Math.max(0, Number(filament.pricePerKg) || 0),
    spool_grams: Math.max(1, Number(filament.spoolGrams) || 1000),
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
