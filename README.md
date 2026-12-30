# TRiDY · Cotizaciones y pedidos de impresión 3D

Herramienta **interna** para el taller de impresión 3D. El flujo está pensado **primero para cotizar rápido** y solo cuando el cliente aprueba se crea el pedido con su seguimiento de producción y cobro.

> **Flujo:** Nueva cotización → agregar productos (enlace, `.3mf` o texto) → revisar precio → guardar → enviar por WhatsApp → cliente aprueba → se crea el pedido → seguimiento.

## Qué incluye

### Cotizaciones (flujo principal)
- **Nueva cotización en segundos**:
  - Cliente y WhatsApp son **opcionales**.
  - El descuento y cualquier ajuste adicional están ocultos en **Más opciones** / **Ajustes avanzados**.
  - Solo se exige agregar al menos un producto.
- **Agregar producto sin formularios largos**:
  - Pegas un enlace de MakerWorld/Printables o subes un `.3mf`/`.gcode` y la app toma automáticamente **título, material, gramos, tiempo y precio**.
  - El campo “Nombre del producto” ya **no se pide** en la vista principal; se usa el título de la página/archivo o un nombre automático (`Producto 1`, `Producto 2`…). Si quieres cambiarlo, está en **Ajustes avanzados**.
  - La cantidad se ajusta con botones `− / +` directamente en la cotización.
  - **Enlace del diseño guardado**: al importar desde una URL, el enlace queda asociado al producto y se muestra como **Ver diseño original** en la cotización y **Abrir diseño** en el pedido (se abre en una pestaña nueva). En productos manuales se puede pegar en **Ajustes avanzados → Link de referencia del diseño**.
  - **Cálculo seguro en cero**: un producto nuevo arranca con costo, precio, total y ganancia en `€0.00`. No se permite agregarlo a la cotización hasta que tenga tiempo de impresión y gramos de material; así nunca se cotiza por error con valores de ejemplo.
- **Bandeja de cotizaciones** con estados:
  - `Borrador` → `Enviada` → `Aprobada` (crea el pedido) o `Rechazada`.
  - Resumen por estado, búsqueda y filtros.
- **Detalle de cotización**:
  - Vista previa del mensaje completo para el cliente.
  - Enviar/re-enviar por WhatsApp (marca la cotización como enviada), copiar texto, editar, rechazar/reabrir.
  - Botón **“Cliente aprobó · Crear pedido”**.
  - **No muestra seguimiento de producción, cobro ni prioridad antes de la aprobación.**

### Pedidos (solo cotizaciones aprobadas)
- Un pedido es una cotización aprobada. Al aprobarla aparecen las herramientas de gestión:
  - Producción: `Por hacer → En cola → Imprimiendo → Post-proceso → Listo → Entregado`.
  - Cobro: `Por cobrar → Abonado → Pagado`.
  - Prioridad `Urgente / Alta / Normal / Baja`, fecha de entrega y alertas de vencidos.
- **Panel de pedidos** con activos, por cobrar, carga por etapa, cola de prioridad y cobros pendientes.
- **Lista y tablero** con búsqueda y filtros.
- **Detalle de pedido** con productos, desglose interno, ganancias, notas privadas y edición.

### Base y utilidades
- **Supabase** para autenticación y persistencia real; RLS con lista blanca de correos (`app_members`).
- **Catálogo compartido** de filamentos e impresoras.
- **Moneda base Euro (€)**: los costos y precios se trabajan en euros. La conversión a bolívares usa por defecto la **tasa oficial BCV del euro** (DolarApi `/v1/euros`), con opción de euro paralelo o tasa manual.
- **Ajustes**: marca, logo, colores, WhatsApp, Instagram, nota al pie, tasas BCV Euro/paralelo y valores por defecto.
- **Datos de pago en la cotización**: el mensaje de WhatsApp incluye automáticamente el bloque de pago móvil y Binance configurado en Ajustes.
- **Cálculo completo por producto**: múltiples filamentos/AMS, electricidad, desgaste, mantenimiento, mano de obra, extras, riesgo, markup/margen, redondeo y precio mínimo.
- **PWA responsive**, interfaz oscura y fuentes locales.

## Tecnología

- React 19 + Vite 8
- Supabase (`@supabase/supabase-js`)
- JSZip para leer `.3mf` localmente
- `lucide-react` para iconos
- API serverless en `api/` (Vercel) y `functions/` (Cloudflare Pages) para tasas y extracción de enlaces
- Pruebas con `node --test`

## Estructura

```text
src/
  App.jsx                     rutas hash, login y acceso
  context/AppProvider.jsx     sesión, datos, tasas, acciones
  pages/
    QuotesPage.jsx            bandeja de cotizaciones
    QuoteBuilderPage.jsx      nueva cotización / edición ágil
    QuoteDetailPage.jsx       detalle, envío, aprobación y rechazo
    ItemEditor.jsx            productos: autocompletar primero, avanzado oculto
    DashboardPage.jsx         panel de pedidos aprobados
    OrdersPage.jsx            lista/tablero de pedidos
    OrderDetailPage.jsx       seguimiento del pedido aprobado
    CatalogPage.jsx, SettingsPage.jsx, LoginPage.jsx
  components/                 Layout, QuoteCard, OrderCard, UI
  js/
    calculator.js             costos y precios
    itemHelpers.js            configuración y snapshot del producto
    orderMath.js              totales, orden/filtros de cotizaciones y pedidos
    quote.js                  mensaje de cotización completa
    smartParser.js            enlaces, .3mf/.gcode y texto
    extractCore.js            extractor endurecido contra SSRF
    ratesCore.js              tasas BCV Euro oficial / euro paralelo
    constants.js, defaults.js
  lib/                        Supabase, repositorio de datos, formato, utilidades
  styles/main.css             sistema visual responsive
supabase/
  migrations/20261230000000_init.sql          esquema base
  migrations/20261230010000_quote_first.sql   pasa a cotizaciones primero
  seed_members.sql                            plantilla de correos autorizados
tests/                        pruebas unitarias
```

## Configuración de Supabase

1. Crea el proyecto en [supabase.com/dashboard](https://supabase.com/dashboard).
2. En **SQL Editor** ejecuta, en orden, las migraciones:
   - [`supabase/migrations/20261230000000_init.sql`](supabase/migrations/20261230000000_init.sql)
   - [`supabase/migrations/20261230010000_quote_first.sql`](supabase/migrations/20261230010000_quote_first.sql)

   Si el proyecto ya tenía el esquema anterior, solo falta ejecutar la segunda: renombra `orders/order_items` a `quotes/quote_items`, agrega `quote_status` y conserva como aprobados los pedidos existentes.
3. Autoriza los correos del equipo con [`supabase/seed_members.sql`](supabase/seed_members.sql) (edítalo con los correos reales).
4. En **Authentication → Users** crea las cuentas con **Auto Confirm User**.
5. Copia `.env.example` a `.env.local`:

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-clave-publica-anon
```

Usa solo la clave pública `anon/publishable`. **Nunca** la `service_role`/secret.

## Desarrollo y pruebas

```bash
npm install
npm run dev       # http://localhost:5173
npm run build
npm run preview
npm test
```

Las pruebas cubren cálculo de costos, formato de duración, totales con descuento, orden/filtros de pedidos y cotizaciones, mensaje completo, parseo de texto y bloqueo de URLs internas.

## Despliegue

- **Vercel**: importa el repo, framework Vite, build `npm run build`, salida `dist`, variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. Las funciones de `api/` se publican automáticamente.
- **Cloudflare Pages**: build `npm run build`, salida `dist`, mismas variables; `functions/api/` se publica automáticamente.

## Seguridad

- RLS activo: solo correos activos en `app_members` pueden leer o escribir.
- La clave pública está protegida por RLS; nunca se usa `service_role` en el frontend.
- Cada producto guarda una foto de su cálculo; cambiar precios del catálogo no altera cotizaciones antiguas.
- La cotización enviada conserva sus precios en euros; los bolívares son referencia a la tasa actual.
- El extractor de enlaces bloquea redes privadas IPv4/IPv6, hosts internos, puertos no estándar y redirecciones no permitidas, y limita el tamaño de respuesta.
