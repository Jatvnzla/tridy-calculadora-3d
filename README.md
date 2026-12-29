# TRiDY · Calculadora móvil de costos de impresión 3D (@somostridy)

PWA rápida, oscura y personalizable con la marca de tu negocio para calcular costos de impresión 3D desde el teléfono (tuyo y el de tu esposa).

## Qué incluye
- **Extracción desde enlaces** (`/api/extract`): compatible con **MakerWorld (Bambu Lab)**, **Printables** (GraphQL) y sitios con metadatos OpenGraph. Si un sitio activa protección anti-bots (HTTP 403/Cloudflare), la app ofrece al instante las 2 alternativas sin fallos:
- **Lector de archivos `.3mf` y `.gcode` en el navegador**: lee `Metadata/slice_info.config` de Bambu Studio / OrcaSlicer (peso exacto por color/bobina, tiempo total, placas y miniatura) sin subir el archivo a ningún servidor.
- **Pegado inteligente de texto**: copia y pega el resumen de Bambu Handy o MakerWorld y extrae horas, minutos, gramos, material y placas automáticamente.
- **Cálculo completo**:
  - Múltiples filamentos / AMS + purga y soportes
  - Electricidad (`W × $/kWh`), depreciación por hora y mantenimiento
  - Mano de obra y post-proceso fijo
  - Extras, empaque y porcentaje de riesgo de fallos
  - **Markup (% sobre costo)** vs **Margen (% real sobre venta)**
  - Redondeo inteligente, precio mínimo y descuento por volumen
  - Conversión en vivo **USD ↔ Bolívares (VES)** con tasa editable desde el encabezado
- **Cotizaciones por WhatsApp**: mensaje profesional para el cliente (sin exponer tus costos) o desglose interno (para compartir entre ustedes).
- **Historial local** con búsqueda, filtros y estados (*Borrador, Enviada, Aprobada, Impresa*).
- **Catálogo editable** de bobinas de filamento y perfiles de impresoras.
- **Marca propia**: cambia nombre, slogan, logo, Instagram, WhatsApp y color de acento en la pestaña **Marca**.
- **Sincronización entre 2 teléfonos** sin base de datos: genera un enlace mágico (`#sync=...`) para enviar por WhatsApp a tu esposa con todos tus precios, bobinas, impresoras, tasa y marca, más respaldo/restauración JSON.

## Desarrollo local
```bash
npm install
npm run dev
```

## Despliegue gratuito (Vercel — recomendado)
1. Sube esta carpeta a un repositorio gratuito en GitHub.
2. Entra en [vercel.com](https://vercel.com) → **Add New Project** → importa tu repositorio.
3. Vercel detecta Vite y el endpoint serverless `api/extract.js` automáticamente. Pulsa **Deploy**.
4. Abre la URL en tu teléfono y en el de tu esposa:
   - **iPhone (Safari)**: botón Compartir → *Agregar a pantalla de inicio*.
   - **Android (Chrome)**: menú `⋮` → *Instalar aplicación*.

## Alternativa gratuita (Cloudflare Pages)
1. Sube el proyecto a GitHub.
2. En Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → conecta tu repositorio.
3. Build command: `npm run build` · Build output directory: `dist`.
4. La función `functions/api/extract.js` se publica automáticamente en `/api/extract`.
