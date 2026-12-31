# TRiDY · Cotizaciones y pedidos de impresión 3D

Aplicación para gestionar el taller de impresión 3D: cotizaciones, pedidos, producción, cobros y un **portal público para que los clientes pidan su estimado sin crear cuenta**.

> **Flujo interno:** Nueva cotización → agregar productos (enlace, `.3mf` o texto) → revisar precio → guardar → enviar por WhatsApp → el cliente aprueba → se crea el pedido → seguimiento y cobro.
>
> **Flujo público:** el cliente abre `/cliente` → pega un enlace de MakerWorld/Printables → elige material y cantidad → ve un precio base estimado → recibe una referencia y un enlace privado de seguimiento → envía el resumen por WhatsApp.

## Qué incluye

### Portal público de clientes (`/cliente`)
- Acceso **sin cuentas**: solo nombre y WhatsApp.
- El cliente pega un enlace público de **MakerWorld o Printables** y la app lee título, perfiles, gramos, tiempo y tipo de material.
- El cliente elige **filamento/material** de la lista que el taller haya marcado como visible, y la **cantidad** con botones `− / +`.
- No elige empaques, post-procesos ni impresora; esas decisiones son internas.
- El **precio base estimado se calcula del lado seguro** con una función de Supabase (`create_public_quote_request`) usando el motor interno, la moneda/tasa activa y un **margen público oculto** (40% sobre venta por defecto, configurable).
- El cliente ve: título, material, cantidad, estimado en la moneda activa, referencia en bolívares (si está activado), estado y aviso:
  > Precio base estimado. Puede subir o bajar según la revisión del modelo y el acuerdo con el responsable de ventas.
- **Nunca ve** costos internos, luz, mano de obra, margen, ganancia, impresora, notas privadas ni configuración interna.
- Al calcular el estimado se guarda una solicitud **pendiente** con referencia `REF-0001` y un **token privado** que da acceso al seguimiento.
- El resumen de WhatsApp se abre con nombre, modelo, enlace, material, cantidad, estimado y referencia prellenados.
- **Seguimiento privado** en `/cliente/estado/<token>`: muestra pendiente, aceptada o rechazada, el motivo de rechazo si existe, el resumen del modelo y un botón para escribir por WhatsApp. Sin pagos en línea.
- El portal solo muestra filamentos marcados como **Visible en portal cliente**. Los ocultos siguen disponibles para el uso interno.

### Panel interno de Solicitudes
- Nueva sección **Solicitudes** con contador de pendientes, búsqueda y filtros por estado.
- Muestra referencia, cliente, teléfono, modelo, enlace, material, cantidad, gramos, tiempo y estimado público.
- **Aceptar y crear borrador**:
  - Crea una cotización interna en estado `borrador`.
  - Recalcula el producto con los costos internos reales y la configuración vigente del taller.
  - El pedido solo nace cuando el cliente aprueba esa cotización final.
  - El borrador queda vinculado a la solicitud; desde el panel se puede abrir.
- **Rechazar**: permite escribir un motivo opcional que el cliente verá en su enlace privado.
- La aceptación es idempotente: el borrador usa un id estable vinculado a la solicitud, para evitar duplicados si se reintenta.

### Cotizaciones y pedidos
- **Nueva cotización en segundos**:
  - Cliente y WhatsApp son opcionales.
  - El descuento está en **Más opciones**.
  - Solo se exige agregar al menos un producto.
- **Agregar producto sin formularios largos**:
  - Se puede pegar un enlace de MakerWorld/Printables o subir un `.3mf`/`.gcode`; la app completa título, material, gramos y tiempo.
  - El nombre se puede cambiar en **Ajustes avanzados**.
  - La cantidad se ajusta con botones `− / +` en la cotización.
  - El enlace del diseño queda guardado y se muestra como **Ver diseño original** en la cotización y **Abrir diseño** en el pedido.
  - **Cálculo seguro en cero**: un producto nuevo arranca en cero y no se puede agregar hasta tener tiempo de impresión y gramos de material.
- **Bandeja de cotizaciones** con estados `Borrador → Enviada → Aprobada / Rechazada`, resumen, búsqueda y filtros.
- **Detalle de cotización** con vista previa del mensaje, envío por WhatsApp, copiar, editar, rechazar/reabrir y **Cliente aprobó · Crear pedido**.
- **Pedidos** (cotizaciones aprobadas):
  - Producción: `Por hacer → En cola → Imprimiendo → Post-proceso → Listo → Entregado`.
  - Cobro: `Por cobrar → Abonado → Pagado`.
  - Prioridad, fecha de entrega, alertas de vencidos, panel, lista y tablero.
- **Tasa congelada**:
  - Al pasar un pedido a **Abonado** o **Pagado** se guarda la tasa vigente, su fuente, la fecha y el total en bolívares.
  - **Abonado → Pagado** conserva la tasa del abono. Directo a **Pagado** captura la tasa de ese momento.
  - Editar productos o descuentos con la tasa congelada recalcula los bolívares con la tasa bloqueada.
  - Volver a **Por cobrar** pide confirmación y avisa que se perderá la tasa congelada; solo confirma si el usuario acepta.
  - El detalle muestra el aviso **Tasa congelada** con la fecha y la tasa.

### Configuración centralizada
- **Color de acento de la marca**: se elige en Ajustes, se previsualiza al instante y se aplica a la interfaz interna y al portal público sin afectar cálculos ni datos.
- **Ajustes → Costos del taller**: electricidad, mano de obra, reserva por fallo, ganancia base, modo de ganancia, redondeo, precio mínimo, purga y tiempo activo.
- **Ajustes → Empaques y post-procesos**: listas editables con costo. Se pueden agregar, editar, desactivar o eliminar. El editor de productos las muestra como opciones seleccionables y suma su costo automáticamente.
- **Ajustes → Impresoras y filamentos**: resumen del catálogo y acceso directo para administrarlo. El catálogo conserva su CRUD propio.
- **Filamentos**: interruptor **Visible en el portal de clientes**. El portal solo recibe nombre, tipo y color; nunca el precio interno.
- **Editor de producto**:
  - Ya no edita luz, mano de obra, fallo, redondeo, precio mínimo, ganancia, preparación ni purga: todo eso se toma de Ajustes.
  - Los precios por kg se toman del catálogo; la cantidad de gramos por línea sí se puede ajustar porque depende del modelo.
  - Se seleccionan empaques y acabados desde las listas; se pueden elegir varios y su costo se suma.
  - Permite fijar un **precio final manual por unidad** (opcional). El descuento general sigue aplicándose a nivel de cotización.
  - Al editar un producto se aplican los costos vigentes del taller y del catálogo. Los pedidos ya guardados conservan su cálculo hasta que se editen.

### Monedas y tasas
- Fuentes disponibles:
  - **Dólar BCV oficial** (DolarApi `/v1/dolares`)
  - **Dólar Binance P2P** (mediana USDT/VES)
  - **Euro BCV oficial** (DolarApi `/v1/euros`)
  - Modo manual.
- Cada nueva cotización guarda moneda (`EUR`/`USD`), fuente y tasa inicial. Las cotizaciones anteriores no se convierten al cambiar la moneda global y conservan su moneda, fuente y tasa inicial como respaldo. Mientras el pedido esté **Por cobrar**, los Bs usan la tasa vigente de su fuente; al pasar a **Abonado** o **Pagado**, la tasa queda congelada.
- Los totales agregados de la bandeja y del panel convierten cada cotización con **su propia tasa efectiva** (incluida la tasa congelada si existe), no con una tasa genérica para todas.
- Al cambiar la moneda de trabajo, la app **confirma** y convierte automáticamente filamentos, impresoras, empaques/post-procesos y los valores monetarios del taller con la tasa cruzada. No modifica cotizaciones ni pedidos existentes.
- El portal público usa la moneda/tasa activa en el momento de la solicitud.
- Si una fuente falla, se conserva la última tasa válida de Ajustes y se puede usar el modo manual; las tasas del servidor se actualizan al iniciar sesión y desde **Actualizar tasas**.

### Base y utilidades
- **Supabase** para autenticación y persistencia real, con RLS y lista blanca de correos (`app_members`).
- **Mensaje de cotización por WhatsApp** con productos, total, equivalente en bolívares y datos de pago móvil/Binance.
- **Extractor de enlaces** con protección contra SSRF y lectura local de `.3mf`.
- **PWA responsive** e interfaz oscura con fuentes locales.

## Tecnología

- React 19 + Vite 8
- Supabase (`@supabase/supabase-js`)
- JSZip para leer `.3mf` localmente
- `lucide-react`
- API serverless en `api/` (Vercel) y `functions/api/` (Cloudflare Pages) para tasas y extracción de enlaces
- Pruebas unitarias con `node --test`

## Estructura

```text
src/
  App.jsx                     rutas internas y públicas, login y acceso
  context/AppProvider.jsx     sesión, datos, tasas, solicitudes y acciones
  pages/
    QuotesPage.jsx            bandeja de cotizaciones
    QuoteBuilderPage.jsx      nueva cotización / edición ágil
    QuoteDetailPage.jsx       detalle, envío, aprobación y rechazo
    ItemEditor.jsx            productos: autocompletar, opciones y precio manual
    DashboardPage.jsx         panel de pedidos aprobados
    OrdersPage.jsx            lista/tablero de pedidos
    OrderDetailPage.jsx       seguimiento, tasa congelada y cobro
    RequestsPage.jsx          bandeja interna de solicitudes públicas
    ClientPortalPage.jsx      cotizador público /cliente
    ClientTrackingPage.jsx    seguimiento privado /cliente/estado/:token
    CatalogPage.jsx           filamentos (visibilidad pública) e impresoras
    SettingsPage.jsx          marca, monedas, costos, portal y extras
  components/
    Layout.jsx, ClientShell.jsx, QuoteCard.jsx, OrderCard.jsx, ui.jsx
  js/
    calculator.js             costos y precios
    currency.js               monedas, fuentes y tasas congeladas
    itemHelpers.js            configuración y snapshot del producto
    orderMath.js              totales, orden/filtros de cotizaciones y pedidos
    quote.js                  mensaje de cotización completa
    smartParser.js            enlaces, .3mf/.gcode y texto
    extractCore.js            extractor endurecido contra SSRF
    ratesCore.js              Euro BCV, Dólar BCV y Dólar Binance P2P
    constants.js, defaults.js
  lib/
    data.js                   acceso a Supabase y conversión del catálogo
    publicPortal.js           RPC públicas y extracción de enlaces
    services.js               solicitudes y armado del borrador interno
    browser.js, format.js, images.js, supabase.js
  styles/main.css             sistema visual responsive
supabase/
  migrations/20261230000000_init.sql                  esquema base
  migrations/20261230010000_quote_first.sql           cotizaciones primero
  migrations/20261231000000_config_currency_portal.sql moneda/tasa congelada, opciones y portal
  seed_members.sql                                    plantilla de correos autorizados
public/_redirects             URLs limpias /cliente en Cloudflare Pages
tests/                        pruebas unitarias
```

## Configuración de Supabase

1. Crea el proyecto en [supabase.com/dashboard](https://supabase.com/dashboard).
2. En **SQL Editor** ejecuta, en orden, las migraciones:
   - [`supabase/migrations/20261230000000_init.sql`](supabase/migrations/20261230000000_init.sql)
   - [`supabase/migrations/20261230010000_quote_first.sql`](supabase/migrations/20261230010000_quote_first.sql)
   - [`supabase/migrations/20261231000000_config_currency_portal.sql`](supabase/migrations/20261231000000_config_currency_portal.sql)

   Si el proyecto ya tiene las dos primeras, ejecuta solo la tercera. La migración es idempotente y crea las columnas de moneda/tasa, las opciones de empaque/post-proceso, la visibilidad pública de filamentos, las solicitudes y las funciones seguras del portal.
3. Autoriza los correos del equipo con [`supabase/seed_members.sql`](supabase/seed_members.sql) (edítalo con los correos reales).
4. En **Authentication → Users** crea las cuentas con **Auto Confirm User**. Recomendado: después de crear las cuentas, desactivar nuevos registros si no los necesitas.
5. Copia `.env.example` a `.env.local`:

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-clave-publica-anon
```

Usa solo la clave pública `anon/publishable`. **Nunca** la `service_role`/secret.

> La migración `20261231000000` publica las funciones `public_portal_config`, `create_public_quote_request` y `get_public_quote_request`, y la tabla `public_quote_requests`. Sin esa migración el portal no funciona.

## Desarrollo y pruebas

```bash
npm install
npm run dev       # http://localhost:5173
npm run build
npm run preview
npm test
```

Las pruebas unitarias cubren cálculo, ceros, totales, filtros, mensaje de WhatsApp, parseo, monedas/tasas y la prioridad de la tasa congelada. El flujo completo de portal, solicitudes, WhatsApp, catálogo y tasa congelada se verifica además con pruebas de navegador en el entorno de desarrollo.

## Despliegue

- **Vercel**: importa el repo, framework Vite, build `npm run build`, salida `dist`, variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. `vercel.json` incluye rewrites para `/cliente` y `/cliente/:path*`; las funciones de `api/` se publican automáticamente.
- **Cloudflare Pages**: build `npm run build`, salida `dist`, mismas variables; `functions/api/` se publica automáticamente y `public/_redirects` resuelve `/cliente` y sus subrutas.
- Las rutas internas siguen usando hash (`/#/cotizaciones`). El portal público usa rutas limpias (`/cliente` y `/cliente/estado/<token>`) y también funciona con `/#/cliente` como respaldo.

## Seguridad y privacidad

- RLS activo: solo correos activos en `app_members` pueden leer o escribir los datos del taller.
- La clave pública está protegida por RLS; nunca se usa `service_role` en el frontend.
- La tabla `public_quote_requests` no tiene permisos para `anon`; el cliente solo puede crear una solicitud y consultar la suya mediante las funciones seguras, por token.
- La configuración pública no devuelve costos, márgenes, ganancias, notas ni ajustes internos. El estimado se calcula en el servidor.
- El enlace de seguimiento contiene un token UUID privado; quien lo tenga puede ver el estado. No incluye costos internos.
- Cada producto guarda una foto de su cálculo. Cambiar precios del catálogo o costos del taller no altera pedidos ya guardados; al editar un producto se aplican los valores vigentes.
- Una cotización conserva su moneda y tasa iniciales. Cuando el pedido pasa a Abonado o Pagado, la tasa queda congelada y los Bs se recalculan con esa tasa.
- El extractor de enlaces bloquea redes privadas IPv4/IPv6, hosts internos, puertos no estándar y redirecciones no permitidas, y limita el tamaño de respuesta.
