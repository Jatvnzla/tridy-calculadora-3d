# TRiDY · Gestión de pedidos y cotizaciones 3D

Herramienta **interna** para administrar el taller de impresión 3D: pedidos con varios productos, prioridades, etapas de producción, control de cobros, catálogo, ajustes de marca y cotización completa por WhatsApp. No es una tienda para clientes: es el panel de trabajo del equipo.

## Qué incluye

- **Pedidos con múltiples productos**: cada pedido pertenece a un cliente y agrupa todos los productos que necesita. La cotización sale completa, con todos los ítems y el total del pedido.
- **Etapas separadas de producción y cobro**:
  - Producción: `Por hacer → En cola → Imprimiendo → Post-proceso → Listo → Entregado`.
  - Cobro: `Por cobrar → Abonado → Pagado`.
- **Prioridad y fechas**: niveles `Urgente`, `Alta`, `Normal`, `Baja` y fecha de entrega. El panel ordena automáticamente por urgencia, fecha y deja los entregados al final.
- **Panel del taller**: pedidos activos, cuánto falta por cobrar, carga por etapa, cola de prioridad y cobros pendientes.
- **Vista de pedidos en Lista o Tablero** con búsqueda (sin distinguir acentos) y filtros por etapa, cobro y prioridad.
- **Detalle de pedido**: seguimiento visual, productos con desglose interno, resumen de costos/ganancia, notas internas, edición y eliminación.
- **Cotización completa por WhatsApp o portapapeles**: un solo mensaje profesional con todos los productos, descuento del pedido, total en USD y referencia en bolívares. No expone costos, márgenes ni notas internas.
- **Editor de productos**:
  - Cantidad, horas/minutos, impresora y múltiples filamentos/AMS.
  - Electricidad, desgaste, mantenimiento, mano de obra, post-proceso, extras, purga y reserva por fallos.
  - Precio por markup o margen real, redondeo y precio mínimo.
  - Autocompletado desde enlaces de MakerWorld/Printables, archivos `.3mf`/`.gcode` o texto pegado.
- **Catálogo compartido** de filamentos e impresoras.
- **Ajustes del negocio**: marca, logo, colores, WhatsApp, Instagram, nota al pie, tasas BCV/Binance P2P/paralelo, valores por defecto y tasa manual.
- **Supabase**: autenticación con correo y contraseña, base de datos Postgres y seguridad por filas (RLS). Dos o más cuentas autorizadas comparten los mismos datos.
- **PWA**: instalable en el teléfono, interfaz responsive y fuentes empaquetadas localmente.

## Tecnología

- React 19 + Vite 8
- Supabase (`@supabase/supabase-js`) para Auth y Postgres
- JSZip para leer `.3mf` en el navegador
- `lucide-react` para iconos y `@fontsource-variable` para fuentes locales
- API serverless en `api/` (Vercel) y `functions/` (Cloudflare Pages) para tasas y extracción de enlaces
- Pruebas con `node --test`

## Estructura

```text
src/
  App.jsx                 rutas hash, login y control de acceso
  main.jsx                entrada de React
  components/             Layout, órdenes/tarjetas y UI base
  context/AppProvider.jsx sesión, datos, tasas, avisos y acciones
  pages/                  Login, Panel, Pedidos, Detalle, Catálogo, Ajustes
  js/
    calculator.js         motor de costos y precios
    itemHelpers.js        configuración de producto y snapshot
    orderMath.js          totales, orden por prioridad y filtros
    quote.js              cotización completa del pedido
    smartParser.js        lectura de enlaces, .3mf/.gcode y texto
    extractCore.js        extractor serverless endurecido contra SSRF
    ratesCore.js          tasas BCV / Binance P2P
    constants.js          etapas, cobros y prioridades
    defaults.js           valores iniciales
  lib/                    Supabase, repositorio de datos, formato y utilidades
  styles/main.css         sistema visual oscuro y responsive
supabase/
  migrations/20261230000000_init.sql   esquema, RLS, datos iniciales
  seed_members.sql                     correos autorizados (plantilla)
tests/                    pruebas del núcleo
api/, functions/          endpoints serverless
```

## 1. Crear el proyecto de Supabase

1. Entra a [supabase.com/dashboard](https://supabase.com/dashboard) y crea un proyecto (por ejemplo `tridy-pedidos`). Guarda la contraseña de la base de datos en un lugar seguro; no hace falta compartirla con la app.
2. En **Project Settings → API** (o **Data API**) copia:
   - **Project URL**, por ejemplo `https://abcdefgh.supabase.co`
   - **anon public / publishable key**
   
   La app usa solo esas dos credenciales públicas. **Nunca uses ni pegues la clave `service_role` / secret.**

## 2. Crear la base de datos

1. Abre **SQL Editor → New query**.
2. Copia y ejecuta el contenido de [`supabase/migrations/20261230000000_init.sql`](supabase/migrations/20261230000000_init.sql). Esto crea:
   - `app_members` (lista blanca de correos)
   - `business_settings`, `filaments`, `printers`
   - `orders`, `order_items`
   - funciones, triggers, índices, políticas RLS y datos iniciales del catálogo/marca.
3. Autoriza los correos del equipo. Edita [`supabase/seed_members.sql`](supabase/seed_members.sql) con los correos reales (en minúsculas) y ejecútalo en el SQL Editor.
4. En **Authentication → Users**, crea una cuenta para cada miembro autorizado con su correo y contraseña. Activa **Auto Confirm User** para que puedan entrar de inmediato. También puedes desactivar el registro público de nuevas cuentas: solo los correos en `app_members` pueden leer o escribir datos gracias a RLS.

## 3. Variables de entorno

Copia `.env.example` como `.env.local` y completa:

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-clave-publica-anon
```

`.env.local` está ignorado por Git. En Vercel/Cloudflare agrega las mismas variables en la configuración del proyecto.

## Desarrollo local

```bash
npm install
npm run dev
```

Abre `http://localhost:5173`. Para probar el build de producción:

```bash
npm run build
npm run preview
```

## Pruebas

```bash
npm test
```

Las pruebas cubren el cálculo de costos, el formato de duración, totales de pedidos con descuento, orden por prioridad/fecha, filtros de búsqueda, la cotización completa y el bloqueo de URLs internas en el extractor.

## Despliegue en Vercel

1. Importa el repositorio en Vercel.
2. Framework: Vite · Build command: `npm run build` · Output: `dist`.
3. Agrega `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en **Environment Variables**.
4. Despliega. Las funciones de `api/extract.js` y `api/rates.js` se publican como serverless automáticamente.

### Alternativa Cloudflare Pages

- Build command: `npm run build` · Output: `dist`.
- Agrega las mismas variables de entorno.
- Las funciones de `functions/api/` se publican automáticamente.

## Seguridad y datos

- **RLS activo** en todas las tablas. Cada política exige que el correo del JWT esté activo en `app_members`.
- La clave `anon` es pública por diseño; la seguridad real está en RLS y en no filtrar la `service_role`.
- Los pedidos guardan una **foto del cálculo** de cada producto (`summary`): si mañana cambias el precio del filamento o de la impresora, los pedidos antiguos mantienen sus costos y precios calculados.
- Los precios en USD de una cotización guardada no cambian. Los bolívares se muestran como referencia con la tasa actual.
- El extractor de enlaces bloquea hosts/redes internas, IPv4/IPv6 privadas, puertos no estándar, redirecciones hacia direcciones no permitidas y limita el tamaño de la respuesta HTML. Aun así, si publicas la app, conviene mantener las dependencias actualizadas y las cuentas autorizadas.
- Los archivos `.3mf` y `.gcode` se procesan localmente en el navegador; no se envían a Supabase ni a ningún servidor.
