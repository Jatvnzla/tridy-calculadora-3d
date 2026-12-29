import JSZip from 'jszip';

function parseDurationToSeconds(text = '') {
  const s = text.trim();
  // Match HH:MM:SS or HH:MM
  const colon = s.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/);
  if (colon) {
    const h = Number(colon[1]);
    const m = Number(colon[2]);
    const sec = Number(colon[3] || 0);
    return h * 3600 + m * 60 + sec;
  }

  let total = 0;
  const d = s.match(/(\d+(?:[.,]\d+)?)\s*(?:d|day|days|d[ií]a|d[ií]as)\b/i);
  const h = s.match(/(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hour|hours|hora|horas)\b/i);
  const m = s.match(/(\d+(?:[.,]\d+)?)\s*(?:m|min|mins|minute|minutes|minuto|minutos)\b/i);
  const sec = s.match(/(\d+(?:[.,]\d+)?)\s*(?:s|sec|secs|seg|segundos)\b/i);
  if (d) total += parseFloat(d[1].replace(',', '.')) * 86400;
  if (h) total += parseFloat(h[1].replace(',', '.')) * 3600;
  if (m) total += parseFloat(m[1].replace(',', '.')) * 60;
  if (sec) total += parseFloat(sec[1].replace(',', '.'));
  return Math.round(total);
}

/**
 * Smart parser for text copied directly from MakerWorld, Bambu Handy, Printables or Bambu Studio.
 */
export function parsePastedText(raw = '') {
  const text = String(raw || '').trim();
  if (!text) return null;

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Duration detection
  const seconds = parseDurationToSeconds(text);

  // Plate count detection
  const plateMatch = text.match(/(\d+)\s*(?:plates?|placas?|camas?)\b/i);
  const platesCount = plateMatch ? Math.max(1, Number(plateMatch[1])) : 1;

  // Material + weight pairs per line or globally
  const matRegex = /(PLA-CF|PETG-CF|PLA\+|PLA\s*Matte|PLA\s*Mate|PLA\s*Silk|PLA\s*Basic|PLA|PETG|ABS|ASA|TPU|PA-CF|PA|PC|HIPS|PVB)/i;
  const filaments = [];
  for (const line of lines) {
    const mMat = line.match(matRegex);
    const mGrams = line.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|grams?|gramos?)\b/i);
    if (mMat && mGrams) {
      const g = parseFloat(mGrams[1].replace(',', '.'));
      if (g > 0) {
        filaments.push({
          type: mMat[1].replace(/\s+/g, ' ').trim().toUpperCase(),
          color: '#10B981',
          usedG: Math.round(g * 100) / 100,
        });
      }
    }
  }

  let totalGrams = 0;
  if (filaments.length > 0) {
    totalGrams = Math.round(filaments.reduce((a, f) => a + f.usedG, 0) * 100) / 100;
  } else {
    const gMatches = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|grams?|gramos?)\b/gi)];
    if (gMatches.length > 0) {
      const values = gMatches.map((m) => parseFloat(m[1].replace(',', '.'))).filter((n) => n > 0);
      if (values.length > 0) {
        totalGrams = Math.max(...values);
      }
    }
  }

  const firstMat = filaments[0]?.type || (text.match(matRegex)?.[1] || 'PLA').toUpperCase();

  // Heuristic title: first clean line that isn't just a metric/URL
  const candidateTitle = lines.find(
    (l) => !/^https?:\/\//i.test(l) && l.length >= 4 && l.length <= 90 && !/^\d+[.,]?\d*\s*(g|h|min|plates?)/i.test(l)
  );

  if (!seconds && !totalGrams) {
    return null;
  }

  return {
    title: candidateTitle || '',
    seconds,
    grams: totalGrams,
    platesCount,
    filaments:
      filaments.length > 0
        ? filaments
        : totalGrams > 0
          ? [{ type: firstMat, color: '#10B981', usedG: totalGrams }]
          : [],
  };
}

/**
 * Parses Bambu Studio / OrcaSlicer .3mf files right in the browser using JSZip.
 * Extracts exact plate count, print time (seconds), total filament weight (g), per-filament color/type, and plate thumbnail.
 */
export async function parseThreeMfFile(file) {
  const name = (file?.name || '').toLowerCase();

  // Support plain .gcode files too!
  if (name.endsWith('.gcode') || name.endsWith('.gco')) {
    const text = await file.text();
    return parseGcodeText(text, file.name);
  }

  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  const sliceInfoFile = zip.file('Metadata/slice_info.config');
  let title = file.name.replace(/\.(gcode\.)?3mf$/i, '').replace(/[_-]+/g, ' ').trim();
  let coverUrl = '';

  // Try extracting thumbnail preview from plate 1
  const thumbFile =
    zip.file('Metadata/plate_1.png') ||
    zip.file('Metadata/plate_no_light_1.png') ||
    zip.file('Auxiliaries/.thumbnails/thumbnail_3mf.png') ||
    zip.file('Metadata/thumbnail_middle.png');

  if (thumbFile) {
    const blob = await thumbFile.async('blob');
    coverUrl = await blobToCompactDataUrl(blob);
  }

  if (sliceInfoFile) {
    const xmlText = await sliceInfoFile.async('text');
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const plateNodes = Array.from(doc.querySelectorAll('plate'));

    let totalSeconds = 0;
    let totalGrams = 0;
    const filamentMap = new Map();
    const plates = [];

    plateNodes.forEach((plateNode, idx) => {
      const meta = {};
      plateNode.querySelectorAll('metadata').forEach((m) => {
        meta[m.getAttribute('key')] = m.getAttribute('value');
      });

      const pred = Number(meta.prediction || 0);
      const weight = Number(meta.weight || 0);
      const plateIndex = Number(meta.index || idx + 1);
      totalSeconds += Number.isFinite(pred) ? pred : 0;
      totalGrams += Number.isFinite(weight) ? weight : 0;

      const plateFilaments = [];
      plateNode.querySelectorAll('filament').forEach((f) => {
        const fid = f.getAttribute('id') || '1';
        const type = (f.getAttribute('type') || 'PLA').trim();
        const color = (f.getAttribute('color') || '#10B981').trim();
        const usedG = Number(f.getAttribute('used_g') || 0);
        const key = `${fid}-${type}-${color}`;
        if (usedG > 0) {
          plateFilaments.push({ type, color, usedG });
          const existing = filamentMap.get(key) || { type, color, usedG: 0 };
          existing.usedG = Math.round((existing.usedG + usedG) * 100) / 100;
          filamentMap.set(key, existing);
        }
      });

      plates.push({
        index: plateIndex,
        name: `Placa ${plateIndex}`,
        seconds: Math.round(pred),
        grams: Math.round(weight * 100) / 100,
        filaments: plateFilaments,
      });
    });

    const filaments = Array.from(filamentMap.values());
    if (!totalGrams && filaments.length > 0) {
      totalGrams = Math.round(filaments.reduce((acc, f) => acc + f.usedG, 0) * 100) / 100;
    }

    if (totalSeconds > 0 || totalGrams > 0) {
      return {
        ok: true,
        source: '3mf',
        title,
        coverUrl,
        seconds: Math.round(totalSeconds),
        grams: Math.round(totalGrams * 100) / 100,
        platesCount: Math.max(1, plates.length),
        needAms: filaments.length > 1,
        filaments,
        plates,
      };
    }
  }

  // Fallback: look for embedded .gcode inside the .3mf (Bambu .gcode.3mf)
  const gcodeFiles = zip.file(/Metadata\/plate_\d+\.gcode$/i);
  if (gcodeFiles.length > 0) {
    let totalSeconds = 0;
    let totalGrams = 0;
    const allFilaments = [];
    for (const gf of gcodeFiles) {
      const content = await gf.async('text');
      const parsed = parseGcodeText(content, gf.name);
      totalSeconds += parsed.seconds || 0;
      totalGrams += parsed.grams || 0;
      if (parsed.filaments?.length) allFilaments.push(...parsed.filaments);
    }
    return {
      ok: true,
      source: '3mf-gcode',
      title,
      coverUrl,
      seconds: Math.round(totalSeconds),
      grams: Math.round(totalGrams * 100) / 100,
      platesCount: gcodeFiles.length,
      needAms: allFilaments.length > 1,
      filaments: allFilaments.length ? mergeFilaments(allFilaments) : [],
      plates: [],
    };
  }

  throw new Error(
    'Este .3mf no contiene datos de laminado (slice_info). Ábrelo en Bambu Studio o OrcaSlicer, dale "Laminar" (Slice) y vuelve a exportarlo, o usa el pegado rápido.'
  );
}

function mergeFilaments(list) {
  const map = new Map();
  for (const f of list) {
    const key = `${f.type}-${f.color}`;
    const prev = map.get(key) || { ...f, usedG: 0 };
    prev.usedG = Math.round((prev.usedG + f.usedG) * 100) / 100;
    map.set(key, prev);
  }
  return Array.from(map.values());
}

function parseGcodeText(text, fileName = 'modelo.gcode') {
  // Inspect first 80 KB and last 40 KB where Bambu/Orca/Prusa/Cura store summary comments
  const slice = text.length > 120000 ? `${text.slice(0, 80000)}\n${text.slice(-40000)}` : text;

  let seconds = 0;
  const timeMatch =
    slice.match(/;\s*total estimated time:\s*([^\n]+)/i) ||
    slice.match(/;\s*model printing time:\s*([^\n;]+)/i) ||
    slice.match(/;\s*estimated printing time.*?=\s*([^\n]+)/i);
  if (timeMatch) {
    seconds = parseDurationToSeconds(timeMatch[1]);
  }
  const curaTime = slice.match(/;TIME:(\d+)/i);
  if (!seconds && curaTime) {
    seconds = Number(curaTime[1]);
  }

  let grams = 0;
  const totalWeightMatch = slice.match(/;\s*total filament weight\s*\[g\]\s*:\s*([0-9.,\s]+)/i);
  const usedWeightMatch = slice.match(/;\s*filament used\s*\[g\]\s*=\s*([0-9.,\s]+)/i);
  const filaments = [];

  if (usedWeightMatch) {
    const vals = usedWeightMatch[1]
      .split(',')
      .map((s) => parseFloat(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (vals.length) {
      grams = Math.round(vals.reduce((a, b) => a + b, 0) * 100) / 100;
      vals.forEach((v) => filaments.push({ type: 'PLA', color: '#10B981', usedG: Math.round(v * 100) / 100 }));
    }
  } else if (totalWeightMatch) {
    const vals = totalWeightMatch[1]
      .split(',')
      .map((s) => parseFloat(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    grams = Math.round(vals.reduce((a, b) => a + b, 0) * 100) / 100;
  }

  return {
    ok: seconds > 0 || grams > 0,
    source: 'gcode',
    title: fileName.replace(/\.gcode?$/i, '').replace(/[_-]+/g, ' ').trim(),
    coverUrl: '',
    seconds,
    grams,
    platesCount: 1,
    needAms: filaments.length > 1,
    filaments: filaments.length ? filaments : grams ? [{ type: 'PLA', color: '#10B981', usedG: grams }] : [],
    plates: [],
  };
}

function blobToCompactDataUrl(blob, maxSize = 360) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/webp', 0.8));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve('');
    };
    img.src = url;
  });
}
