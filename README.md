# TRiDY · Cotizaciones y pedidos de impresión 3D

Aplicación para gestionar el taller de impresión 3D: cotizaciones, pedidos, producción, cobros y un **portal público para que los clientes pidan su estimado sin crear cuenta**.

> **Flujo interno:** Nueva cotización → agregar productos (enlace, `.3mf` o texto) → revisar precio → guardar → enviar por WhatsApp → el cliente aprueba → se crea el pedido → seguimiento y cobro.
>
> **Flujo público:** el cliente abre `/cliente` → completa sus datos → agrega uno o varios modelos y cantidades → elige material y colores → ve el estimado actualizarse en vivo en cada paso → revisa el resumen → confirma la solicitud → recibe una referencia única y un enlace privado de seguimiento → envía el resumen por WhatsApp.

## Qué incluye

### Portal público de clientes (`/cliente`)
- Acceso **sin cuentas**: solo nombre y WhatsApp.
- **Asistente por pasos dentro de la misma URL**, sin formularios largos:
  1. **Tus datos**: nombre y WhatsApp. Se recuerdan en el navegador (almacenamiento local) para próximas visitas y se pueden olvidar desde el mismo paso.
  2. **Modelos y cantidad**: se pueden agregar hasta **10 modelos distintos**, cada uno con su enlace, perfil de impresión, gramos, tiempo y cantidad.
  3. **Materiales y colores**: el cliente elige el filamento de cada línea de color (hasta 8 colores por modelo). Si el perfil trae varios colores se cargan sus líneas; si es de un solo color, se puede agregar otro color igualmente.
  4. **Resumen**: revisa los modelos, cantidades y colores antes de confirmar.
- El **estimado se muestra desde el paso de Modelos** y se recalcula automáticamente al cambiar el perfil, la cantidad, el material o los colores. Los pasos 2, 3 y 4 muestran el precio de cada modelo y el total agrupado, sin esperar al final.
- Al agregar o quitar colores, los gramos del modelo se reparten automáticamente entre los colores elegidos y se mantiene el total de gramos del perfil. El equipo puede afinar ese reparto al revisar la solicitud.
- El cliente elige **filamento/material** de la lista que el taller haya marcado como visible. El portal no elige empaques, post-procesos ni impresora.
- Todos los modelos viajan en **una sola solicitud agrupada**, con una única referencia y un único estimado total.
- Cada modelo conserva su **miniatura de portada** en Modelos, Materiales, Resumen, Resultado, Seguimiento y también en el panel interno de Solicitudes. Si no hay imagen o falla la carga, se muestra un icono de respaldo.
- El **estimado en vivo y el precio al confirmar** usan el mismo motor interno del servidor (`estimate_public_quote_request_multi` y `create_public_quote_request_multi`), la moneda/tasa activa y un **margen público oculto** (40% sobre venta por defecto, configurable). El estimado en vivo es de solo lectura y no crea solicitudes.
- El cliente ve: modelos, cantidades, materiales/colores, estimado por modelo y total en la moneda activa, referencia en bolívares (si está activado), estado y aviso:
  > Precio base estimado. Puede subir o bajar según la revisión del modelo y el acuerdo con el responsable de ventas.
- **Nunca ve** costos internos, luz, mano de obra, margen, ganancia, impresora, notas privadas ni configuración interna.
- Al confirmar la solicitud se guarda una solicitud **pendiente** con referencia `REF-0001` y un **token privado** que da acceso al seguimiento.
- El resumen de WhatsApp se abre con nombre, cada modelo y su enlace, cantidad, colores con sus gramos, subtotales, estimado total, aviso y referencia.
- **Seguimiento privado** en `/cliente/estado/<token>`: muestra pendiente, aceptada o rechazada, el motivo de rechazo si existe, todos los modelos con sus colores y cantidades, el estimado total y un botón para escribir por WhatsApp. Sin pagos en línea.
- El portal solo muestra filamentos marcados como **Visible en portal cliente**. Los ocultos siguen disponibles para el uso interno.

### Panel interno de Solicitudes
- Nueva sección **Solicitudes** con contador de pendientes, búsqueda y filtros por estado.
- Cada solicitud muestra referencia, cliente, teléfono, estimado público y una tarjeta por modelo con enlace, cantidad, gramos, tiempo, materiales/colores y subtotal.
- **Aceptar y crear borrador**:
  - Crea **una sola cotización interna** en estado `borrador` con un producto por cada modelo solicitado.
  - Cada producto conserva todas sus líneas de color y gramos; se recalcula con los costos internos reales y la configuración vigente del taller.
  - El pedido solo nace cuando el cliente aprueba esa cotización final.
  - El borrador queda vinculado a la solicitud; desde el panel se puede abrir.
- **Rechazar**: permite escribir un motivo opcional que el cliente verá en su enlace privado.
- La aceptación es idempotente: el borrador usa un id estable vinculado a la solicitud, para evitar duplicados si se reintenta.
- Las solicitudes anteriores de un solo modelo se siguen mostrando y aceptando correctamente.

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
    services.js               solicitudes agrupadas y armado de productos internos
    portalWizard.js           pasos, colores, reparto de gramos y payload del portal
    browser.js, format.js, images.js, supabase.js
  styles/main.css             sistema visual responsive
supabase/
  migrations/20261230000000_init.sql                  esquema base
  migrations/20261230010000_quote_first.sql           cotizaciones primero
  migrations/20261231000000_config_currency_portal.sql moneda/tasa congelada, opciones y portal
  migrations/20261231010000_portal_multi_model.sql     varios modelos y colores por solicitud
  migrations/20261231020000_portal_cover_urls.sql      portada de cada modelo para miniaturas
  migrations/20261231030000_portal_live_estimate.sql   estimado en vivo con el mismo motor de precios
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
   - [`supabase/migrations/20261231010000_portal_multi_model.sql`](supabase/migrations/20261231010000_portal_multi_model.sql)
   - [`supabase/migrations/20261231020000_portal_cover_urls.sql`](supabase/migrations/20261231020000_portal_cover_urls.sql)
   - [`supabase/migrations/20261231030000_portal_live_estimate.sql`](supabase/migrations/20261231030000_portal_live_estimate.sql)

   Si el proyecto ya tiene las cinco primeras, ejecuta solo la sexta. Todas son idempotentes: la tercera crea las columnas de moneda/tasa, las opciones de empaque/post-proceso, la visibilidad pública de filamentos, las solicitudes y las funciones base del portal; la cuarta agrega la lista segura de modelos/colores por solicitud y la función `create_public_quote_request_multi`; la quinta agrega la portada del modelo a cada elemento para las miniaturas del portal y del seguimiento; la sexta centraliza el cálculo en un motor interno compartido y añade `estimate_public_quote_request_multi` para mostrar el estimado en vivo sin crear la solicitud.
3. Autoriza los correos del equipo con [`supabase/seed_members.sql`](supabase/seed_members.sql) (edítalo con los correos reales).
4. En **Authentication → Users** crea las cuentas con **Auto Confirm User**. Recomendado: después de crear las cuentas, desactivar nuevos registros si no los necesitas.
5. Copia `.env.example` a `.env.local`:

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-clave-publica-anon
```

Usa solo la clave pública `anon/publishable`. **Nunca** la `service_role`/secret.

> La migración `20261231000000` publica `public_portal_config`, `create_public_quote_request` y `get_public_quote_request`, y la tabla `public_quote_requests`. La migración `20261231010000` añade `items` a esa tabla y `create_public_quote_request_multi`; el asistente actual usa esa función. La migración `20261231020000` conserva `cover_url` dentro de cada modelo para mostrar las miniaturas en el resultado, el seguimiento y Solicitudes. La migración `20261231030000` comparte el motor de precios entre la creación y el estimado en vivo, sin exponer costos ni margen. Las solicitudes antiguas se leen con un único modelo y se muestran igual en el seguimiento y en el panel.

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
- El servidor valida las solicitudes públicas: máximo 10 modelos y 8 colores por modelo, filamentos visibles, gramos y tiempos positivos y enlaces HTTP(S).
- El enlace de seguimiento contiene un token UUID privado; quien lo tenga puede ver el estado. No incluye costos internos.
- El nombre y WhatsApp del cliente se guardan solo en el almacenamiento local de su dispositivo para prellenar el primer paso; no se envían al taller hasta confirmar la solicitud. También se guardan localmente las portadas de sus solicitudes recientes como respaldo del seguimiento. El cliente puede borrar los datos con **Olvidar mis datos**.
- Cada producto guarda una foto de su cálculo. Cambiar precios del catálogo o costos del taller no altera pedidos ya guardados; al editar un producto se aplican los valores vigentes.
- Una cotización conserva su moneda y tasa iniciales. Cuando el pedido pasa a Abonado o Pagado, la tasa queda congelada y los Bs se recalculan con esa tasa.
- El extractor de enlaces bloquea redes privadas IPv4/IPv6, hosts internos, puertos no estándar y redirecciones no permitidas, y limita el tamaño de respuesta.
