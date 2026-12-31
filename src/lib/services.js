import { supabase } from './supabase.js';
import { buildItemRecord } from '../js/itemHelpers.js';

export async function fetchPublicQuoteRequests() {
  const { data, error } = await supabase
    .from('public_quote_requests')
    .select('*')
    .order('request_number', { ascending: false });
  if (error) throw new Error(error.message || 'No se pudieron cargar las solicitudes.');
  return (data || []).map((r) => ({
    id: r.id,
    requestNumber: r.request_number,
    reference: `REF-${String(r.request_number).padStart(4, '0')}`,
    publicToken: r.public_token,
    status: r.status,
    clientName: r.client_name,
    clientPhone: r.client_phone,
    modelUrl: r.model_url,
    modelTitle: r.model_title,
    profileName: r.profile_name,
    seconds: Number(r.seconds) || 0,
    grams: Number(r.grams) || 0,
    filamentId: r.filament_id,
    materialName: r.material_name,
    materialType: r.material_type,
    materialColor: r.material_color,
    quantity: Number(r.quantity) || 1,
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
  }));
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

/**
 * Convierte una solicitud pública aceptada en una cotización interna en borrador.
 * Usa el motor interno real para recalcular con costos actuales; el negocio podrá ajustar antes de enviar.
 */
export function buildDraftFromPublicRequest(request, { filaments, printers, brand }) {
  const filament = filaments.find((f) => f.id === request.filamentId) || null;
  const spool = filament || filaments[0] || null;
  const config = {
    modelName: request.modelTitle || 'Producto',
    sourceUrl: request.modelUrl || '',
    sourceType: 'portal',
    license: '',
    coverUrl: '',
    notes: '',
    quantity: request.quantity || 1,
    hours: Math.floor((request.seconds || 0) / 3600),
    minutes: Math.round(((request.seconds || 0) % 3600) / 60),
    platesCount: 1,
    printerId: printers[0]?.id || 'bambu-a1',
    filaments: [
      {
        id: crypto.randomUUID(),
        filamentId: spool?.id || '',
        label: filament?.name || request.materialName || 'Material',
        color: request.materialColor || filament?.color || '#10B981',
        grams: Number(request.grams) || 0,
        pricePerKg: filament?.pricePerKg ?? 20,
      },
    ],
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
    name: request.modelTitle || 'Producto',
    quantity: request.quantity || 1,
    config,
    printers,
    brand,
  });
}
