import { supabase } from './supabase.js';
import { buildItemRecord } from '../js/itemHelpers.js';

function mapPortalLine(line = {}) {
  return {
    filamentId: line.filament_id || '',
    materialName: line.material_name || '',
    materialType: line.material_type || '',
    materialColor: line.material_color || '#10B981',
    grams: Number(line.grams) || 0,
  };
}

function fallbackPortalItem(row) {
  return {
    modelUrl: row.model_url || '',
    modelTitle: row.model_title || '',
    profileName: row.profile_name || '',
    coverUrl: '',
    seconds: Number(row.seconds) || 0,
    grams: Number(row.grams) || 0,
    quantity: Number(row.quantity) || 1,
    filamentId: row.filament_id || '',
    materialName: row.material_name || '',
    materialType: row.material_type || '',
    materialColor: row.material_color || '#10B981',
    estimatedUnitPrice: Number(row.estimated_unit_price) || 0,
    estimatedTotal: Number(row.estimated_total) || 0,
    lines: [
      {
        filamentId: row.filament_id || '',
        materialName: row.material_name || '',
        materialType: row.material_type || '',
        materialColor: row.material_color || '#10B981',
        grams: Number(row.grams) || 0,
      },
    ],
  };
}

function mapPortalItem(item = {}) {
  const lines = (Array.isArray(item.lines) ? item.lines : []).map(mapPortalLine).filter((line) => line.filamentId || line.materialName || line.grams > 0);
  const firstLine = lines[0] || {};
  return {
    modelUrl: item.model_url || '',
    modelTitle: item.model_title || '',
    profileName: item.profile_name || '',
    coverUrl: item.cover_url || '',
    seconds: Number(item.seconds) || 0,
    grams: Number(item.grams) || lines.reduce((sum, line) => sum + line.grams, 0),
    quantity: Math.max(1, Number(item.quantity) || 1),
    filamentId: item.filament_id || firstLine.filamentId || '',
    materialName: item.material_name || firstLine.materialName || '',
    materialType: item.material_type || firstLine.materialType || '',
    materialColor: item.material_color || firstLine.materialColor || '#10B981',
    estimatedUnitPrice: Number(item.estimated_unit_price) || 0,
    estimatedTotal: Number(item.estimated_total) || 0,
    lines,
  };
}

export async function fetchPublicQuoteRequests() {
  const { data, error } = await supabase
    .from('public_quote_requests')
    .select('*')
    .order('request_number', { ascending: false });
  if (error) throw new Error(error.message || 'No se pudieron cargar las solicitudes.');
  return (data || []).map((r) => {
    const storedItems = Array.isArray(r.items) ? r.items : [];
    const items = storedItems.length ? storedItems.map(mapPortalItem) : [fallbackPortalItem(r)];
    const first = items[0] || fallbackPortalItem(r);
    const firstLine = first.lines?.[0] || {};
    return {
      id: r.id,
      requestNumber: r.request_number,
      reference: `REF-${String(r.request_number).padStart(4, '0')}`,
      publicToken: r.public_token,
      status: r.status,
      clientName: r.client_name,
      clientPhone: r.client_phone,
      modelUrl: r.model_url,
      modelTitle: first.modelTitle || r.model_title || '',
      profileName: first.profileName || r.profile_name || '',
      seconds: first.seconds || Number(r.seconds) || 0,
      grams: first.grams || Number(r.grams) || 0,
      filamentId: firstLine.filamentId || r.filament_id || '',
      materialName: firstLine.materialName || r.material_name || '',
      materialType: firstLine.materialType || r.material_type || '',
      materialColor: firstLine.materialColor || r.material_color || '#10B981',
      quantity: first.quantity || Number(r.quantity) || 1,
      items,
      itemCount: items.length,
      currency: r.currency,
      rateSource: r.rate_source,
      exchangeRate: Number(r.exchange_rate) || 0,
      estimatedUnitPrice: Number(r.estimated_unit_price) || 0,
      estimatedTotal: Number(r.estimated_total) || 0,
      estimatedTotalVes: Number(r.estimated_total_ves) || 0,
      disclaimer: r.disclaimer,
      rejectionReason: r.rejection_reason || '',
      convertedQuoteId: r.converted_quote_id || null,
      reviewedAt: r.reviewed_at || null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  });
}

export async function updatePublicQuoteRequest(id, patch) {
  const row = { updated_at: new Date().toISOString() };
  if ('status' in patch) row.status = patch.status;
  if ('rejectionReason' in patch) row.rejection_reason = patch.rejectionReason || '';
  if ('reviewedBy' in patch) row.reviewed_by = patch.reviewedBy || null;
  if ('convertedQuoteId' in patch) row.converted_quote_id = patch.convertedQuoteId || null;
  if (patch.status && patch.status !== 'pendiente') row.reviewed_at = new Date().toISOString();
  const { data, error } = await supabase.from('public_quote_requests').update(row).eq('id', id).select('*').single();
  if (error) throw new Error(error.message || 'No se pudo actualizar la solicitud.');
  return data;
}

function buildDraftFromPortalItem(item, { filaments, printers, brand }) {
  const sourceLines =
    Array.isArray(item.lines) && item.lines.length
      ? item.lines
      : [
          {
            filamentId: item.filamentId,
            materialName: item.materialName,
            materialType: item.materialType,
            materialColor: item.materialColor,
            grams: item.grams,
          },
        ];
  const filamentLines = sourceLines.map((line) => {
    const spool = filaments.find((filament) => filament.id === line.filamentId) || null;
    const fallback = filaments[0] || null;
    return {
      id: crypto.randomUUID(),
      filamentId: spool?.id || fallback?.id || line.filamentId || '',
      label: spool?.name || line.materialName || 'Material',
      color: line.materialColor || spool?.color || '#10B981',
      grams: Math.max(0, Number(line.grams) || 0),
      pricePerKg: Math.max(0, Number(spool?.pricePerKg ?? fallback?.pricePerKg ?? 20)),
    };
  });
  const config = {
    modelName: item.modelTitle || 'Producto',
    sourceUrl: item.modelUrl || '',
    sourceType: 'portal',
    license: '',
    coverUrl: item.coverUrl || '',
    notes: '',
    quantity: item.quantity || 1,
    hours: Math.floor((Number(item.seconds) || 0) / 3600),
    minutes: Math.round(((Number(item.seconds) || 0) % 3600) / 60),
    platesCount: 1,
    printerId: printers[0]?.id || 'bambu-a1',
    filaments: filamentLines,
    purgeGrams: Number(brand.defaultPurgeGrams) || 0,
    electricityRate: Number(brand.defaultElectricityRate ?? 0.12),
    prepMinutes: Number(brand.defaultPrepMinutes ?? 15),
    laborRate: Number(brand.defaultLaborRate ?? 5),
    flatPostProcess: 0,
    extrasCost: 0,
    extrasNote: '',
    packageOptionIds: [],
    postProcessOptionIds: [],
    legacyExtrasCost: 0,
    failurePct: Number(brand.defaultFailurePct ?? 8),
    pricingMode: brand.defaultPricingMode === 'margin' ? 'margin' : 'markup',
    profitPct: Number(brand.defaultMarkupPct ?? 60),
    rounding: brand.defaultRounding || '0.5',
    minPrice: Number(brand.defaultMinPrice ?? 2),
    discountPct: 0,
  };
  return buildItemRecord({
    name: item.modelTitle || 'Producto',
    quantity: item.quantity || 1,
    config,
    printers,
    brand,
  });
}

/**
 * Convierte una solicitud pública agrupada en los productos de una cotización
 * interna en borrador. Recalcula cada producto con los costos vigentes.
 */
export function buildDraftItemsFromPublicRequest(request, options) {
  const items = Array.isArray(request.items) && request.items.length ? request.items : [fallbackPortalItem(request)];
  return items.map((item) => buildDraftFromPortalItem(item, options));
}

/** Compatibilidad con el flujo anterior de un solo modelo. */
export function buildDraftFromPublicRequest(request, options) {
  return buildDraftItemsFromPublicRequest(request, options)[0];
}
