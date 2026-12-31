# UnFocus Mall

Tienda de ropa con React, Vite, Express y MySQL/MariaDB. Los precios se almacenan en pesos argentinos (ARS); la tienda puede mostrar una conversión indicativa a USD.

## Requisitos

- Node.js 22 o superior para la aplicación; Node.js 24 para el migrador desde SQLite.
- Una base MySQL/MariaDB con el esquema de `mysql-migration/schema.sql`.
- npm

## Desarrollo

1. Copia `.env.example` como `.env`.
2. Configura `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` y `DB_PASSWORD`; prepara el esquema antes de iniciar. Define `ADMIN_EMAIL` y `ADMIN_PASSWORD` en `.env`. La contraseña inicial debe tener al menos 14 caracteres.
3. Ejecuta `npm run dev`.

Vite y la API se inician juntos. La tienda queda en `http://localhost:5173` (si el puerto está ocupado, Vite elige el siguiente) y la API escucha en el puerto `3001`.

En el primer arranque se crea/promueve como administrador el correo indicado en `ADMIN_EMAIL`. Las cuentas registradas desde la tienda siempre son clientes; la API no acepta que el usuario elija o cambie su rol. El rol no se muestra en la interfaz.

## Cuentas y pedidos

El registro crea una cuenta de cliente. Las sesiones usan cookies `HttpOnly` y las contraseñas se derivan con scrypt. Favoritos, pedidos y notificaciones quedan asociados a la cuenta en MySQL.

### Checkout y envío

1. En la bolsa, "Continuar" abre el paso **Datos de entrega**: nombre, teléfono, domicilio (o retiro en persona si hay dirección de retiro configurada), localidad, provincia, código postal e indicaciones. Si la cuenta tiene direcciones guardadas, se ofrece la predeterminada; si no, se recuperan los datos del último pedido.
2. Hay que aceptar los términos y condiciones.
3. El pedido se guarda en ARS con estado **Pendiente de pago** (subtotal + envío) y se redirige a Mercado Pago.

El costo de envío, el umbral de envío gratis, la dirección de retiro y los datos legales de la tienda se editan en **Administrar tienda → Envíos y datos legales** (valores iniciales desde `.env`: `SHIPPING_COST_ARS`, `FREE_SHIPPING_THRESHOLD_ARS`, `PICKUP_ADDRESS`, `STORE_*`). El envío por defecto es 0.

### Estados de pedido

`pending_payment` → `paid` → `shipped` → `delivered`, o `cancelled`.

- Pagado: lo confirma el webhook de Mercado Pago (o el admin).
- Enviado/Entregado: solo para pedidos pagados. Al marcar "enviado" el admin indica transporte, código y link de seguimiento, que el cliente ve en su cuenta.
- Un pedido pendiente conserva el enlace para reintentar el pago. Con más de 3 pagos rechazados se cancela y se libera el stock.
- Una notificación repetida de Mercado Pago no revierte un pedido ya enviado.

### Emails

Se envían por SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `CONTACT_FROM_EMAIL`): pago recibido, pedido despachado, pedido cancelado, recuperación de contraseña, formulario de contacto y recordatorios de bolsas abandonadas. Sin SMTP configurado no se envía nada y la app sigue funcionando.

### Funcionalidades de tienda

- **Expiración de pedidos**: los pedidos en `pending_payment` pasan a cancelados tras `PENDING_ORDER_EXPIRY_DAYS` (3 por defecto) y devuelven stock, cupón y saldo de tarjeta.
- **Webhook seguro**: se valida la cabecera `x-signature` con `MP_WEBHOOK_SECRET` (clave secreta de Webhooks en el panel de Mercado Pago).
- **Cuotas y medios de pago**: los gestiona Mercado Pago. La transferencia bancaria se configura en el admin (titular, banco, CBU, alias) y el checkout muestra los pasos.
- **Entrega estimada**: el checkout calcula un rango en días hábiles según retiro o provincia y lo muestra antes del pago.
- **Bolsas recuperables**: la bolsa se conserva en el navegador y, cuando existe un correo, se guarda temporalmente. Tras `ABANDONED_CART_DELAY_HOURS` (24 por defecto) se envía un enlace privado para restaurarla; se descarta al comprar o vence en 30 días.
- **Stock**: cancelar un pedido desde el admin restaura stock (y cupón/saldo de tarjeta); reactivarlo lo vuelve a descontar.
- **Emails**: bienvenida, pedido creado, pago confirmado, envío; baja de newsletter con enlace.
- **Aviso de reposición**: el cliente puede pedir un aviso por talla sin iniciar sesión; al cargar stock en el admin, se envía un email a las personas suscritas (requiere SMTP).
- **Direcciones**: las cuentas pueden guardar varias direcciones, editarlas, borrar y elegir la predeterminada; el checkout permite seleccionar una guardada.
- **Búsqueda**: sugerencias globales por nombre, categoría y características, con acceso directo a la ficha.
- **Envío**: la ficha y el checkout calculan el importe configurado para la provincia seleccionada. No es una cotización en tiempo real; la generación de etiquetas requiere credenciales de Paq.ar.
- **Correo Argentino Paq.ar**: en **Administrar tienda → Pedidos → Configurar remitente y paquete** se editan los datos del remitente, servicio y paquete. Se guardan en MySQL y prevalecen sobre los valores iniciales del entorno; son accesibles solo a administradores. La clave API, el acuerdo, el entorno y la URL permanecen en variables del servidor. Guardar no verifica las credenciales.
- **Tarifas de envío**: en **Administrar tienda → Configuración → Tarifas de envío por provincia** se carga manualmente el costo base y un margen fijo en pesos para cada provincia; el cliente paga la suma. Si una provincia no tiene costo base, se usa el costo de envío general. El umbral de envío gratis sigue vigente. Paq.ar no proporciona aquí cotizaciones automáticas.
- **Seguimiento**: la cuenta muestra una línea de estado del pedido y el enlace/código externo cargado por administración. La consulta automática de movimientos del transportista requiere su API.
- **Defensa del consumidor** y botón de baja en el pie y en las páginas legales.
- **Catálogo**: orden por precio, novedad y popularidad; "vistos recientemente" (con recomendaciones aleatorias para usuarios nuevos, sin repetir el producto abierto); galería de 3 a 10 imágenes con zoom (admin con carga múltiple).
- **Preguntas frecuentes**: página `?legal=faq` con las dudas más comunes.
- **Compra como invitado**: sin cuenta, con nombre, email y teléfono; si el email ya tiene cuenta se pide iniciar sesión. Al registrarse con ese email se heredan los pedidos.
- **Cupones**: porcentaje o monto fijo, mínimo de compra, usos máximos y vencimiento; se administran en el panel admin. No aplican a tarjetas de regalo.
- **Tarjeta de regalo**: producto digital de 30.000 a 1.000.000 ARS (montos predefinidos o libre). Al confirmarse el pago se envía por email un código `GC-XXXX-XXXX-XXXX`, canjeable (parcial o total) en el checkout. El admin puede emitir códigos manualmente, consultar su saldo y los clientes pueden vincularlos a su cuenta; una vez vinculada, solo su titular puede usarla.
- **Descuentos por producto**: el admin define un descuento porcentual (1-90 %) o en pesos sobre el precio original, que nunca se modifica. Se muestra el precio tachado, el final y la etiqueta -X %; el servidor cobra siempre el precio con descuento.
- **Accesibilidad (WCAG 2.2 AA)**: enlace "Saltar al contenido", contraste de texto >= 4,5:1, objetivos t
á
ctiles >= 24 px, bolsa como di
á
logo con foco atrapado y Escape, nombres accesibles coherentes con el texto visible y `prefers-reduced-motion`. Auditado con axe-core sin violaciones en tienda, bolsa y panel admin.

### Páginas legales

Términos y condiciones, política de privacidad, cambios y devoluciones y botón de arrepentimiento (`?legal=terminos|privacidad|cambios|arrepentimiento`), enlazadas desde el pie. Son textos genéricos que deben ser revisados por un profesional antes de vender. La guía de talles (ficha de producto) usa medidas orientativas definidas en `garmentMeasurements` (`src/App.tsx`): reemplázalas por las reales.

El formulario de arrepentimiento registra la solicitud en **Administrar tienda → Mensajes**, muestra un código `AR-…` e intenta enviar un acuse al cliente y una notificación al equipo. Si el correo falla, muestra el código igualmente y avisa al cliente; el equipo debe consultar el panel y gestionar el acuse manualmente. No hay reintento automático de correo. Configura y prueba SMTP, revisa el panel y cumple los plazos aplicables.

El pie muestra el banner Data Fiscal 960/D proporcionado por el titular. `DATA_FISCAL_LINK` y `DATA_FISCAL_IMAGE_URL` permiten reemplazar juntas sus URLs públicas oficiales; si están vacías, se usa el código incorporado. Deben ser HTTPS de `afip.gob.ar` o `arca.gob.ar`, salvo el enlace oficial `http://qr.afip.gob.ar/` provisto por ARCA; una configuración inválida impide el arranque. La imagen se carga por HTTPS. Sigue las comprobaciones de [`LAUNCH_CHECKLIST.md`](./LAUNCH_CHECKLIST.md). No se acepta HTML arbitrario. Data Fiscal no genera facturas.

El comprobante de la cuenta es interno y no reemplaza una factura fiscal. La facturación automática con ARCA está pendiente de definición; consulta al contador y utiliza entretanto un procedimiento autorizado.
## Monedas

ARS es la moneda base de catálogo, administración y pedidos. Si `USD_ARS_RATE` queda vacío, la API consulta la cotización de venta oficial publicada por DolarAPI; la cifra USD es informativa. Se puede fijar una tasa propia en `.env` si la política comercial requiere otra referencia.

## Persistencia y despliegue

- MySQL/MariaDB: configurar las variables `DB_*` y preparar el esquema antes de arrancar. La migración opcional desde SQLite se explica en `mysql-migration/README.md` y solo importa productos.
- Respaldos: usar el mecanismo del proveedor para MySQL/MariaDB y las imágenes persistentes, y probar la restauración en un entorno aislado. `scripts/backup-production.ps1` solo copia SQLite y archivos; no respalda MySQL.
- Imágenes subidas desde el panel: los archivos se guardan en `uploads/` (o en `UPLOAD_DIR`) y MySQL guarda sus rutas; no se almacenan dentro de la base de datos. En producción, los paths relativos de `UPLOAD_DIR` se guardan bajo `$HOME/unfocus-data/`. Las imágenes de `ident/` son solo de prueba/desarrollo y no se sirven en producción; cargar las fotos reales desde el panel admin después del despliegue.
- `.env`, la base de datos y las imágenes subidas están excluidos de Git.
- Para producción, configura `NODE_ENV=production`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `PASSWORD_RESET_HMAC_SECRET`, almacenamiento persistente y HTTPS; ejecuta `npm run build` y luego `npm start`.

### Secreto de recuperación de contraseña

`PASSWORD_RESET_HMAC_SECRET` es obligatorio en producción y debe contener al menos 32 bytes. Genera el valor localmente, sin reutilizar contraseñas ni secretos de otros servicios:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Antes del despliegue, pega el valor generado en la variable `PASSWORD_RESET_HMAC_SECRET` del panel de entorno de la Node.js Web App en Hostinger. No lo guardes en `.env.example` ni en otro archivo del repositorio, no lo incluyas en logs y no lo publiques.

El secreto debe conservarse estable entre reinicios y despliegues. Cambiarlo puede invalidar solicitudes de recuperación pendientes, así que cualquier rotación debe planificarse sabiendo que los enlaces o códigos emitidos antes del cambio dejarán de funcionar.

## Mercado Pago

Para habilitar pago online, completa en `.env`:

- `MP_ACCESS_TOKEN`: token de acceso privado de Mercado Pago.
- `PUBLIC_BASE_URL`: URL pública de la tienda, por ejemplo `https://unfocus.shop`.
- `PUBLIC_SAME_AS`: URLs públicas oficiales de redes o directorios, separadas por comas; si queda vacía, se usa el perfil de Instagram de UnFocus (`@unfocus.shop`). Se publican en `sameAs` del JSON-LD.

Cuando `MP_ACCESS_TOKEN` existe, el checkout crea una preferencia de pago (con el envío como ítem si tiene costo) y redirige a la pasarela. El webhook `POST /api/payments/webhook` actualiza el estado del pedido a `paid` cuando Mercado Pago lo confirme.

- `MP_RETURN_URL`: a dónde vuelve el comprador. `auto_return` solo se envía si es HTTPS.
- Local: Mercado Pago necesita una URL pública para el webhook. Usa un túnel (por ejemplo `cloudflared tunnel --url http://localhost:3001`) y define `MP_WEBHOOK_URL` con la URL resultante; cambia cada vez que se reinicia el túnel.
- Producción: no definas `MP_WEBHOOK_URL`; con `NODE_ENV=production` se usa `PUBLIC_BASE_URL/api/payments/webhook`.
- Un pedido se cancela automáticamente con más de 3 intentos de pago rechazados.
- La firma `x-signature` se comprueba cuando está configurado `MP_WEBHOOK_SECRET`; sin esa variable el servidor acepta notificaciones sin validarla y muestra una advertencia. Verifica su configuración y funcionamiento en producción.

### Hostinger (Business/Cloud con Node.js Web Apps)

1. Crear el subdominio (ej. `dev.unfocus.shop`) y una Node.js Web App conectada al repositorio de GitHub; elegir Node 22 o superior.
2. Build command: `npm install && npm run build`. Start command: `npm start`.
3. Variables en el panel: `NODE_ENV=production`, `PUBLIC_BASE_URL=https://dev.unfocus.shop`, `PASSWORD_RESET_HMAC_SECRET`, `MP_WEBHOOK_SECRET`, `MP_ACCESS_TOKEN` (credenciales de prueba), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, SMTP y datos de la tienda. En producción, el webhook se construye a partir de `PUBLIC_BASE_URL`.
4. Configurar `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` y `DB_PASSWORD` con la base MySQL de Hostinger y preparar el esquema. Las imágenes se guardan fuera del despliegue bajo `$HOME/unfocus-data/uploads/`, o en el path persistente indicado por `UPLOAD_DIR`.

### Descubrimiento por agentes

- `robots.txt` publica `Content-Signal: search=yes, ai-train=no`.
- Las páginas públicas se sirven con contenido HTML inicial, título, descripción, canonical y datos JSON-LD; la organización publica teléfono y perfiles sociales. Las rutas desconocidas devuelven 404.
- `/llms.txt` ofrece el índice del sitio; `/?tienda=1` presenta el catálogo, `/about` la página «Nuestra mirada», `/contact` el formulario y `/?diario=1` el espacio de publicaciones y newsletter. La portada negocia Markdown con `Accept: text/markdown`.
- `/.well-known/mcp/server-card.json` anuncia la URL del endpoint MCP de solo lectura `/mcp`, que expone `search_products`.
- En navegadores compatibles, la tienda registra `search_unfocus_products` mediante WebMCP.

### Paquete Docker

El ZIP `unfocus-deploy.zip` incluye el código, los recursos de marca y la configuración Docker, pero no `.env`, usuarios, SQLite ni imágenes subidas. En el host:

1. Descomprime el ZIP y copia `.env.example` a `.env`.
2. Completa `ADMIN_EMAIL` y `ADMIN_PASSWORD` con una contraseña nueva de al menos 14 caracteres. No uses valores de ejemplo ni compartas el archivo.
3. Configura `APP_PORT` si el puerto 3001 está ocupado.
4. Con HTTPS configurado en el host o proxy, deja `COOKIE_SECURE` vacío. Para una prueba HTTP local solamente, usa `COOKIE_SECURE=false`.
5. Ejecuta `docker compose up -d --build` y revisa `docker compose logs -f unfocus`.

Docker requiere una base MySQL externa y conserva las imágenes cargadas en `uploads/`. Desde el contenedor `DB_HOST` debe identificar un servidor accesible, no necesariamente `localhost`. El archivo de Compose no se ha validado en este entorno.

Comprobaciones locales: `npm run build` y `npm run lint`.

## Lista de pendientes


Estado actual: MVP funcional y base de datos reiniciada (solo cuenta admin y catálogo con 10 unidades por prenda). Antes de vender hay que definir `MP_WEBHOOK_SECRET`, cargar datos bancarios y legales en el admin, probar pagos reales y cargar las fotos de producto desde el panel admin. Detalle en [`todo`](./todo).

Ver el archivo [`todo`](./todo): checklist del MVP y comparativa con tiendas como nike.com.
