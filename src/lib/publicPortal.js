import { supabase } from './supabase.js';

export async function fetchPortalConfig() {
  const { data, error } = await supabase.rpc('public_portal_config');
  if (error) throw new Error(error.message || 'No se pudo cargar el portal.');
  return data;
}

export async function analyzeModelLink(url) {
  const res = await fetch(`/api/extract?url=${encodeURIComponent(url)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) throw new Error(data?.message || 'No se pudo leer el enlace del modelo.');
  const profiles = (Array.isArray(data.profiles) ? data.profiles : []).filter(
    (profile) => Number(profile.grams) > 0 && Number(profile.seconds) > 0
  );
  if (profiles.length === 0) {
    throw new Error('El enlace no tiene perfiles de impresión con tiempo y gramos. Prueba con otro enlace o escríbenos por WhatsApp.');
  }
  return { ...data, profiles };
}

export async function createPublicQuoteRequest(payload) {
  const { data, error } = await supabase.rpc('create_public_quote_request', {
    p_client_name: payload.clientName,
    p_client_phone: payload.clientPhone,
    p_model_url: payload.modelUrl,
    p_model_title: payload.modelTitle,
    p_profile_name: payload.profileName,
    p_seconds: payload.seconds,
    p_grams: payload.grams,
    p_filament_id: payload.filamentId,
    p_quantity: payload.quantity,
  });
  if (error) throw new Error(error.message || 'No se pudo crear la solicitud.');
  return data;
}

export async function createPublicQuoteRequestMulti(payload) {
  const { data, error } = await supabase.rpc('create_public_quote_request_multi', {
    p_client_name: payload.clientName,
    p_client_phone: payload.clientPhone,
    p_items: payload.items,
  });
  if (error) throw new Error(error.message || 'No se pudo crear la solicitud.');
  return data;
}

export async function estimatePublicQuoteRequestMulti(payload) {
  const { data, error } = await supabase.rpc('estimate_public_quote_request_multi', {
    p_items: payload.items,
  });
  if (error) {
    const missingFunction =
      error.code === 'PGRST202' || /could not find the function/i.test(error.message || '');
    throw new Error(
      missingFunction
        ? 'El estimado en vivo no está disponible por ahora. Puedes continuar; el precio se confirmará al enviar.'
        : error.message || 'No se pudo calcular el estimado en vivo.'
    );
  }
  return data;
}

export async function fetchPublicRequest(token) {
  const { data, error } = await supabase.rpc('get_public_quote_request', { p_token: token });
  if (error) throw new Error(error.message || 'No se pudo consultar la solicitud.');
  if (!data) throw new Error('No encontramos esta solicitud. Verifica que el enlace esté completo.');
  return data;
}
