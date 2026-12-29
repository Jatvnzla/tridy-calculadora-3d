// Shared serverless extractor for 3D model links (MakerWorld, Printables, generic OpenGraph).
// Pure Web APIs so it works unchanged on Vercel Functions, Cloudflare Pages Functions, and Vite dev middleware.

const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

function isBlockedHost(hostname) {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  // Block private IPv4 ranges to avoid SSRF
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [, a, b] = ipv4.map(Number);
    if (
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a === 0
    ) {
      return true;
    }
  }
  return false;
}

export function validateModelUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('Ingresa un enlace válido.');
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('El enlace no tiene un formato válido (ej. https://makerworld.com/...).');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Solo se permiten enlaces http:// o https://.');
  }
  if (isBlockedHost(parsed.hostname)) {
    throw new Error('Ese enlace no está permitido.');
  }
  return parsed;
}

function parseSeconds(val) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function parseGrams(val) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)));
}

function extractMeta(html, propertyOrName) {
  const re1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${propertyOrName}["'][^>]+content=["']([^"']*)["'][^>]*>`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${propertyOrName}["'][^>]*>`,
    'i'
  );
  const m = html.match(re1) || html.match(re2);
  return m ? decodeHtmlEntities(m[1].trim()) : '';
}

function extractHintsFromText(text = '') {
  const clean = text.replace(/\s+/g, ' ');
  let totalSeconds = 0;

  // Match "1d 4h 20m" / "2 h 35 min"
  const dMatch = clean.match(/(\d+(?:[.,]\d+)?)\s*(?:d|day|days|d[ií]a|d[ií]as)\b/i);
  const hMatch = clean.match(/(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hour|hours|hora|horas)\b/i);
  const mMatch = clean.match(/(\d+(?:[.,]\d+)?)\s*(?:m|min|mins|minute|minutes|minuto|minutos)\b/i);
  if (dMatch || hMatch || mMatch) {
    totalSeconds += (dMatch ? parseFloat(dMatch[1].replace(',', '.')) * 86400 : 0);
    totalSeconds += (hMatch ? parseFloat(hMatch[1].replace(',', '.')) * 3600 : 0);
    totalSeconds += (mMatch ? parseFloat(mMatch[1].replace(',', '.')) * 60 : 0);
  }

  let grams = 0;
  const gMatch = clean.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|grams|gramos)\b/i);
  if (gMatch) {
    grams = parseFloat(gMatch[1].replace(',', '.'));
  }

  const matMatch = clean.match(/\b(PLA-CF|PETG-CF|PLA\+|PETG|PLA|ABS|ASA|TPU|PA-CF|PA|PC|HIPS|PVB)\b/i);
  const material = matMatch ? matMatch[1].toUpperCase() : '';

  return {
    seconds: Math.round(totalSeconds),
    grams: Math.round(grams * 100) / 100,
    material,
  };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 9500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function extractMakerWorld(parsedUrl) {
  const modelMatch = parsedUrl.pathname.match(/\/(?:models|design)\/(\d+)/i);
  if (!modelMatch) {
    return {
      ok: false,
      source: 'makerworld',
      message: 'No se encontró un ID de modelo en el enlace de MakerWorld. Abre la página del modelo y copia su URL.',
    };
  }
  const modelId = modelMatch[1];
  const hashProfileMatch =
    parsedUrl.hash.match(/profileId-(\d+)/i) ||
    parsedUrl.search.match(/profileId=(\d+)/i);
  const requestedProfileId = hashProfileMatch ? Number(hashProfileMatch[1]) : null;
  const origin = parsedUrl.hostname.endsWith('.cn') ? 'https://makerworld.com.cn' : 'https://makerworld.com';
  const apiUrl = `${origin}/api/v1/design-service/design/${modelId}?handle=en`;

  let res;
  try {
    res = await fetchWithTimeout(apiUrl, {
      headers: {
        accept: 'application/json, text/plain, */*',
        'accept-language': 'en-US,en;q=0.9,es;q=0.8',
        referer: `${origin}/`,
        origin,
        'user-agent': USER_AGENT,
      },
    });
  } catch (err) {
    return {
      ok: false,
      blocked: true,
      source: 'makerworld',
      modelId,
      message:
        err?.name === 'AbortError'
          ? 'MakerWorld tardó demasiado en responder. Usa la lectura de archivo .3mf o pega los datos del modelo.'
          : 'No pudimos conectar con MakerWorld desde el servidor. Usa el lector de .3mf o pegado rápido.',
    };
  }

  const contentType = res.headers.get('content-type') || '';
  if (res.status === 403 || res.status === 429 || res.status === 503 || !contentType.includes('json')) {
    return {
      ok: false,
      blocked: true,
      source: 'makerworld',
      modelId,
      status: res.status,
      message:
        'MakerWorld restringió la lectura automática desde el servidor (protección anti-bots). Puedes descargar el .3mf y abrirlo aquí o pegar el texto de la ficha en 1 segundo.',
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      source: 'makerworld',
      modelId,
      status: res.status,
      message: `MakerWorld respondió con estado ${res.status}. Verifica que el modelo sea público.`,
    };
  }

  const data = await res.json();
  const instances = Array.isArray(data?.instances) ? data.instances : [];
  const profiles = instances.map((inst) => {
    const rawFilaments = Array.isArray(inst?.instanceFilaments) ? inst.instanceFilaments : [];
    const filaments = rawFilaments
      .map((f) => ({
        type: String(f?.type || 'PLA').trim(),
        color: f?.color ? (String(f.color).startsWith('#') ? String(f.color) : `#${f.color}`) : '#10B981',
        usedG: parseGrams(f?.usedG),
        usedM: parseGrams(f?.usedM),
      }))
      .filter((f) => f.usedG > 0 || f.usedM > 0);

    const rawPlates = Array.isArray(inst?.extention?.modelInfo?.plates)
      ? inst.extention.modelInfo.plates
      : [];
    const plates = rawPlates.map((p, idx) => ({
      index: Number(p?.index || idx + 1),
      name: p?.name || `Placa ${Number(p?.index || idx + 1)}`,
      seconds: parseSeconds(p?.prediction),
      grams: parseGrams(p?.weight),
      thumbnail: p?.thumbnail || '',
      filaments: Array.isArray(p?.filaments)
        ? p.filaments.map((pf) => ({
            type: String(pf?.type || 'PLA').trim(),
            color: pf?.color ? (String(pf.color).startsWith('#') ? String(pf.color) : `#${pf.color}`) : '#10B981',
            usedG: parseGrams(pf?.usedG || pf?.used_g),
          }))
        : [],
    }));

    const totalFromFilaments = filaments.reduce((acc, f) => acc + f.usedG, 0);
    const totalFromPlates = plates.reduce((acc, p) => acc + p.grams, 0);
    const totalWeight = parseGrams(inst?.weight) || parseGrams(totalFromFilaments) || parseGrams(totalFromPlates);
    const totalSeconds =
      parseSeconds(inst?.prediction) ||
      plates.reduce((acc, p) => acc + p.seconds, 0);

    return {
      id: Number(inst?.id || 0),
      title: String(inst?.title || 'Perfil de impresión').trim(),
      seconds: totalSeconds,
      grams: totalWeight,
      cover: inst?.cover || data?.coverUrl || '',
      needAms: Boolean(inst?.needAms || filaments.length > 1),
      filaments,
      plates,
    };
  });

  const selectedProfile =
    (requestedProfileId && profiles.find((p) => p.id === requestedProfileId)) ||
    (data?.defaultInstanceId && profiles.find((p) => p.id === Number(data.defaultInstanceId))) ||
    profiles[0] ||
    null;

  return {
    ok: true,
    source: 'makerworld',
    url: parsedUrl.href,
    modelId,
    title: String(data?.title || 'Modelo de MakerWorld').trim(),
    coverUrl: data?.coverUrl || selectedProfile?.cover || '',
    creator: data?.creator?.name || '',
    license: data?.license || '',
    needAms: Boolean(data?.needAms || selectedProfile?.needAms),
    selectedProfileId: selectedProfile?.id || null,
    profiles,
  };
}

async function extractPrintables(parsedUrl) {
  const modelMatch = parsedUrl.pathname.match(/\/model\/(\d+)/i);
  if (!modelMatch) {
    return {
      ok: false,
      source: 'printables',
      message: 'No se encontró un ID de modelo en el enlace de Printables.',
    };
  }
  const modelId = modelMatch[1];
  const query = `
    query GetModel($id: ID!) {
      print(id: $id) {
        id
        name
        summary
        slug
        images {
          filePath
        }
        user {
          publicUsername
        }
        license {
          name
        }
        gcodes {
          id
          name
          printDuration
          weight
          layerHeight
          nozzleDiameter
          material {
            name
          }
        }
      }
    }
  `;

  let res;
  try {
    res = await fetchWithTimeout('https://api.printables.com/graphql/', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'user-agent': USER_AGENT,
      },
      body: JSON.stringify({ query, variables: { id: modelId } }),
    });
  } catch {
    return {
      ok: false,
      blocked: true,
      source: 'printables',
      modelId,
      message: 'No se pudo conectar con Printables. Usa el lector .3mf / .gcode o el pegado rápido.',
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      blocked: res.status === 403 || res.status === 429,
      source: 'printables',
      modelId,
      message: `Printables respondió con estado ${res.status}.`,
    };
  }

  const payload = await res.json();
  const print = payload?.data?.print;
  if (!print) {
    return {
      ok: false,
      source: 'printables',
      modelId,
      message: 'No se encontró el modelo en Printables.',
    };
  }

  const gcodes = Array.isArray(print.gcodes) ? print.gcodes : [];
  const profiles = gcodes.map((g, idx) => ({
    id: Number(g.id || idx + 1),
    title: g.name || `Perfil ${idx + 1}`,
    seconds: parseSeconds(g.printDuration),
    grams: parseGrams(g.weight),
    cover: '',
    needAms: false,
    filaments: g.weight
      ? [
          {
            type: g.material?.name || 'PLA',
            color: '#10B981',
            usedG: parseGrams(g.weight),
            usedM: 0,
          },
        ]
      : [],
    plates: [],
  }));

  const coverPath = print.images?.[0]?.filePath || '';
  const coverUrl = coverPath
    ? coverPath.startsWith('http')
      ? coverPath
      : `https://media.printables.com/${coverPath.replace(/^\/+/, '')}`
    : '';

  const hints = extractHintsFromText(`${print.name || ''} ${print.summary || ''}`);

  return {
    ok: true,
    source: 'printables',
    url: parsedUrl.href,
    modelId,
    title: String(print.name || 'Modelo de Printables').trim(),
    coverUrl,
    creator: print.user?.publicUsername || '',
    license: print.license?.name || '',
    needAms: false,
    selectedProfileId: profiles[0]?.id || null,
    profiles:
      profiles.length > 0
        ? profiles
        : hints.grams || hints.seconds
          ? [
              {
                id: 1,
                title: 'Estimado desde descripción',
                seconds: hints.seconds,
                grams: hints.grams,
                cover: coverUrl,
                needAms: false,
                filaments: hints.grams
                  ? [{ type: hints.material || 'PLA', color: '#10B981', usedG: hints.grams, usedM: 0 }]
                  : [],
                plates: [],
              },
            ]
          : [],
    partial: profiles.length === 0,
    message:
      profiles.length === 0
        ? 'Se obtuvo el nombre y portada de Printables, pero el modelo no tiene archivos G-code con peso/tiempo. Ingresa los gramos y tiempo del laminador o sube el .3mf.'
        : '',
  };
}

async function extractGeneric(parsedUrl) {
  let res;
  try {
    res = await fetchWithTimeout(parsedUrl.href, {
      headers: {
        accept: 'text/html,application/xhtml+xml',
        'user-agent': USER_AGENT,
      },
    });
  } catch {
    return {
      ok: false,
      blocked: true,
      source: 'web',
      message: 'No pudimos leer esa página directamente. Puedes pegar el texto de la ficha o subir el archivo .3mf.',
    };
  }

  if (res.status === 403 || res.status === 429 || res.status === 503) {
    return {
      ok: false,
      blocked: true,
      source: 'web',
      status: res.status,
      message:
        'Ese sitio bloquea la lectura automática desde servidores. Usa la opción de archivo .3mf o pega el texto de la descripción.',
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      source: 'web',
      status: res.status,
      message: `La página respondió con estado ${res.status}.`,
    };
  }

  const html = await res.text();
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const title =
    extractMeta(html, 'og:title') ||
    (titleMatch ? decodeHtmlEntities(titleMatch[1].trim()) : parsedUrl.hostname);
  const coverUrl = extractMeta(html, 'og:image') || '';
  const description = extractMeta(html, 'og:description') || extractMeta(html, 'description') || '';
  const hints = extractHintsFromText(`${title} ${description}`);

  const hasMetrics = hints.grams > 0 || hints.seconds > 0;

  return {
    ok: true,
    source: 'web',
    partial: !hasMetrics,
    url: parsedUrl.href,
    title: title.slice(0, 120),
    coverUrl,
    creator: '',
    license: '',
    needAms: false,
    selectedProfileId: hasMetrics ? 1 : null,
    profiles: hasMetrics
      ? [
          {
            id: 1,
            title: 'Detectado en metadatos',
            seconds: hints.seconds,
            grams: hints.grams,
            cover: coverUrl,
            needAms: false,
            filaments: hints.grams
              ? [{ type: hints.material || 'PLA', color: '#10B981', usedG: hints.grams, usedM: 0 }]
              : [],
            plates: [],
          },
        ]
      : [],
    message: hasMetrics
      ? 'Datos aproximados detectados en la página. Verifica que coincidan con tu laminador.'
      : 'Se obtuvo el título y la imagen del enlace, pero no contenía peso ni tiempo público. Complétalos abajo o carga el .3mf.',
  };
}

export async function extractModelFromUrl(rawUrl) {
  const parsedUrl = validateModelUrl(rawUrl);
  const host = parsedUrl.hostname.toLowerCase();

  if (host.includes('makerworld.com')) {
    return extractMakerWorld(parsedUrl);
  }
  if (host.includes('printables.com')) {
    return extractPrintables(parsedUrl);
  }
  return extractGeneric(parsedUrl);
}
