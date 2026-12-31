# Checklist de lanzamiento a producción

Proceso de salida a producción en Hostinger. El desarrollo de funcionalidades sigue en [`todo`](./todo).

Ramas: `dev` es la de desarrollo y `main` es la que se despliega en Hostinger.

## 1. Hostinger

- [ ] Crear el subdominio de prueba (`dev.unfocus.shop`) o usar `unfocus.shop` directamente.
- [ ] Crear la Node.js Web App conectada a la rama `main` del repo `NicoAquino67/Unfocus-store`.
- [ ] Elegir Node 22 o superior.
- [ ] Build: `npm install && npm run build`. Start: `npm start`.
- [ ] Confirmar que el HTTPS del dominio está activo.
- [ ] Configurar la base MySQL de Hostinger y las variables `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` y `DB_PASSWORD`; preparar el esquema antes de arrancar la API.
- [ ] Confirmar que `UPLOAD_DIR` (si no se configura, `uploads`) se resuelva bajo `$HOME/unfocus-data/uploads/`.
- [ ] Verificar que Hostinger conserve `$HOME/unfocus-data/` entre redespliegues.
- [ ] Cargar las fotos reales de los productos desde el panel admin después del despliegue.

## 2. Variables de entorno (cargar en el panel, nunca en git)

- [ ] `NODE_ENV=production`
- [ ] `PUBLIC_BASE_URL` con el dominio final.
- [ ] `ADMIN_EMAIL` y `ADMIN_PASSWORD` (contraseña fuerte).
- [ ] `PASSWORD_RESET_HMAC_SECRET` con al menos 32 bytes. Generarlo localmente con `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` y configurarlo en el panel de entorno de la Node.js Web App en Hostinger antes del despliegue. Es obligatorio en producción, debe conservarse estable entre reinicios y despliegues y nunca debe publicarse, registrarse en logs ni subirse al repositorio. Cambiarlo puede invalidar solicitudes de recuperación pendientes.
- [ ] `MP_ACCESS_TOKEN` (primero de prueba, luego real).
- [ ] `MP_ENVIRONMENT`.
- [ ] En producción, comprobar que `PUBLIC_BASE_URL` sea el dominio público: el servidor construye desde allí `/api/payments/webhook`; `MP_WEBHOOK_URL` se usa fuera de producción.
- [ ] `MP_WEBHOOK_SECRET` (clave secreta de Webhooks del panel de Mercado Pago).
- [ ] `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `CONTACT_FROM_EMAIL`, `CONTACT_TO_EMAIL`.
- [ ] Datos de la tienda: `STORE_LEGAL_NAME`, `STORE_TAX_ID`, `STORE_ADDRESS`, `STORE_EMAIL`, `STORE_PHONE`.
- [ ] Envío: `SHIPPING_COST_ARS`, `FREE_SHIPPING_THRESHOLD_ARS`, `PICKUP_ADDRESS`.
- [ ] `PENDING_ORDER_EXPIRY_DAYS` (3 por defecto).

## 3. Mercado Pago

- [ ] Registrar el webhook de producción en el panel de Mercado Pago.
- [ ] Probar el flujo completo con credenciales de prueba:
  - [ ] Pago aprobado.
  - [ ] Pago rechazado y reintento.
  - [ ] Pedido pendiente que retoma el pago.
  - [ ] Pedido que se cancela después de más de 3 intentos rechazados o cancelados.
- [ ] Confirmar que el webhook llega y que el `x-signature` se valida.
- [ ] Pasar a credenciales reales.
- [ ] Hacer una compra real de monto bajo y revisar pedido, email y stock.
- [ ] Reembolsar la compra de prueba desde Mercado Pago.

## 4. Contenido y datos (panel admin)

- [ ] Cargar datos bancarios para transferencias.
- [ ] Cargar los datos legales de la tienda.
- [ ] Revisar los textos legales: términos, privacidad, devoluciones, defensa del consumidor y botón de baja.
- [ ] Cargar productos reales: fotos (mínimo 3), precios, talles y stock.
- [ ] Revisar o eliminar el stock y los descuentos de prueba.
- [ ] Revisar la tarjeta de regalo (rangos y monto libre).
- [ ] Crear los cupones iniciales, si aplica.
- [ ] Revisar las preguntas frecuentes.

## 5. Pruebas finales en el sitio publicado

- [ ] Registro, login y recuperación de contraseña.
- [ ] Compra como invitado y con cuenta.
- [ ] Cupón, envío y retiro.
- [ ] Transferencia: se ve la sección con los datos de cuenta.
- [ ] Emails: bienvenida, pedido creado, cambio de estado y contacto.
- [ ] Admin: cancelar un pedido y comprobar que se restaura el stock.
- [ ] Cambiar estado de pedidos y comprobar el seguimiento.
- [ ] Revisar en móvil.
- [ ] Prueba manual de accesibilidad: lector de pantalla y zoom 200 %.
- [ ] Revisar Lighthouse (rendimiento).

## 6. Operación

- [ ] Backup periódico de la base y de las imágenes (carpeta persistente).
- [ ] Probar una restauración del backup.
- [ ] Proteger la rama `main` en GitHub (Settings → Branches).
- [ ] Revisar los logs tras el lanzamiento.
- [ ] Verificar que no hay secretos en el repo.

## Flujo de ramas

1. Desarrollar y probar en `dev`.
2. Cuando esté probado: `git checkout main`, `git merge dev` y `git push origin main`.
3. Hostinger redespliega desde `main`.
4. Volver a `dev` para seguir trabajando.

## Auditoría fiscal, de consumo y técnica

Este checklist contrasta la auditoría externa compartida con el código local. Una casilla marcada indica solo lo expresamente comprobado en el código; no acredita cumplimiento legal ni funcionamiento en producción. Revisar textos y obligaciones con contador y asesor legal. Las modificaciones locales requieren despliegue y verificación.

### Acciones críticas y fiscales

- [ ] **Data Fiscal 960/D — titular:** comprobar el banner proporcionado y su destino en el sitio publicado; verificar que corresponda al titular y dominio registrado.
- [ ] **CUIT — titular/contador:** verificar vigencia, titularidad, condición fiscal, actividades, domicilio fiscal electrónico, facturas de proveedores, habilitación y personal si corresponden.
- [ ] **Identificación — titular:** en Administrar tienda → Configuración → Envíos y datos legales, cargar nombre legal, CUIT, domicilio completo, correo y teléfono reales; comprobar que coincidan con los registros fiscales y el pie de la web.
- [ ] **Facturas electrónicas — titular/contador:** comprobar punto de venta, comprobantes, CAE, correlatividad y facturación de ventas y transferencias, así como conciliación por el importe que corresponda. El comprobante de la cuenta es interno y no fiscal. La integración automática con ARCA, las notas de crédito y sus reglas se pospusieron por decisión del titular; mientras tanto usar un procedimiento de facturación autorizado y acordado con el contador.
- [ ] **Arrepentimiento — titular:** desplegar y probar el formulario sin iniciar sesión, conservar el código `AR-…`, comprobar que aparezca en Administrar tienda → Mensajes, que lleguen ambos correos y que el equipo responda dentro del plazo aplicable. Si falla el correo, la solicitud queda registrada pero no existe reintento automático: controlar el panel y responder manualmente. No se debe exigir motivo.
- [ ] **Normativa de arrepentimiento — asesor legal:** revisar la vigencia y aplicabilidad de las disposiciones citadas en la auditoría y validar el procedimiento y acuse. Se retiró la referencia a la Resolución 424/2020 del texto local; el artículo 34 de la Ley 24.240 es la referencia utilizada para el plazo.
- [ ] **Etiquetado físico — titular/proveedor:** verificar información obligatoria, permanencia, legibilidad y datos correctos en las prendas; una ficha web no reemplaza el etiquetado físico.
- [ ] **Ingresos Brutos — contador:** verificar inscripción provincial y eventual Convenio Multilateral según la actividad y jurisdicciones.

### Consumo, privacidad y gestión

- [ ] **Garantía legal — asesor/titular:** revisar la redacción local sobre los seis meses para bienes nuevos no consumibles, el procedimiento y los gastos; desplegar y comprobarla.
- [ ] **Plazo de arrepentimiento — asesor/titular:** comprobar consistencia del plazo desde la entrega o celebración del contrato, lo que ocurra último, en páginas, correos y documentación aplicables.
- [ ] **Devoluciones — titular:** definir y cumplir retirada, reembolso y gastos según el caso y medio de pago; verificar con el asesor que la política comercial no limite derechos legales.
- [ ] **Transparencia fiscal de precios — contador:** determinar las obligaciones concretas según el régimen y los impuestos aplicables. No restar automáticamente un 21 % ni usar el porcentaje de costos del panel como IVA fiscal.
- [ ] **Medios de pago — titular:** verificar que términos y FAQ coincidan con las opciones habilitadas; la transferencia requiere datos bancarios configurados y confirmación manual.
- [ ] **Horarios — titular:** definir y publicar horarios reales, zona horaria y canales disponibles; confirmar requisitos aplicables con asesor legal.
- [ ] **Reclamos — titular:** identificar el área responsable y revisar diariamente las solicitudes, incluida la gestión manual de correos fallidos.
- [ ] **Privacidad — titular/asesor:** revisar responsable, derechos, plazos, conservación, servicios utilizados, condiciones para transferencias internacionales y leyendas aplicables; los textos locales son una base, no asesoramiento.
- [ ] **Alojamiento — titular:** confirmar con Hostinger el país de alojamiento de aplicación, base, copias y servicios de correo, y documentar transferencias internacionales si las hay.
- [ ] **Registro de bases — titular/asesor:** determinar ante la AAIP si corresponde registrar las bases y qué otras obligaciones aplican.
- [ ] **Tarjetas de regalo — titular/contador:** verificar los textos contra el uso real, saldo, restricciones, pérdida y devoluciones; definir tratamiento fiscal de venta y canje antes de automatizar comprobantes.
- [ ] **Backend y webhooks — titular/técnico:** comprobar en producción `MP_WEBHOOK_SECRET`, recepción y firma. El código consulta el pago a Mercado Pago y compara moneda e importe, pero sin secreto acepta notificaciones sin verificar firma. Verificar también los demás controles técnicos detallados abajo.
- [ ] **Trazabilidad fiscal — titular/contador:** conciliar pedidos, pagos brutos, comisiones, devoluciones y facturas autorizadas; no existe vínculo automático con facturas ARCA.

### Productos y presentación

- [ ] **Reclamos oficiales — titular:** verificar que el enlace a la Ventanilla Federal Única funcione desde la página de Defensa del Consumidor.
- [ ] **Mind Unfiltered — titular:** revisar el nombre y slug en el catálogo real. Antes de cambiar el slug corregir enlaces y conservar compatibilidad con URLs anteriores; no se modificaron datos de producción.
- [ ] **Textos alternativos — titular:** revisar los textos reales de todas las imágenes de productos y tarjeta regalo en el panel; los datos existentes pueden diferir de los valores iniciales del código.
- [ ] **Fichas técnicas — titular/proveedor:** completar composición, fabricante, origen, cuidados, corte y medidas reales, entre otros datos pertinentes; no publicar valores supuestos.
- [ ] **Despacho y entrega — titular:** comprobar y comunicar plazos reales y condiciones de cada zona/transportista.
- [ ] **Pie de página — titular:** comprobar datos legales, contacto, acceso destacado al arrepentimiento y Data Fiscal en escritorio y móvil tras el despliegue.

### Data Fiscal: pasos del titular

El [trámite oficial](https://www.argentina.gob.ar/servicio/obtener-el-formulario-de-data-fiscal) indica ingresar a ARCA con CUIT y clave fiscal nivel 2 o superior, abrir **Formulario 960 D**, seleccionar el CUIT y, en **Banner en sitio web**, ingresar el dominio, guardar y obtener el HTML oficial. No compartas la clave fiscal ni certificados.

El código proporcionado por el titular ya está incorporado: el enlace oficial usa `http://qr.afip.gob.ar/` y la imagen se carga por HTTPS. El enlace HTTP redirigió a una página HTTPS oficial al probarlo; HTTPS directo en ese host no respondió. El servidor acepta dos variables opcionales para reemplazarlo: `DATA_FISCAL_LINK` y `DATA_FISCAL_IMAGE_URL`, que deben cargarse juntas y ser URLs HTTPS de `afip.gob.ar` o `arca.gob.ar`, salvo el enlace HTTP oficial de `qr.afip.gob.ar`. Una configuración incompleta o inválida impide el arranque. No se ejecuta HTML ni JavaScript pegado. Ambas variables son públicas, no credenciales.

Después del despliegue, comprobar que el distintivo oficial se vea en el pie, que abra el destino correcto del titular y que el dominio registrado coincida. Si hay variables Data Fiscal existentes en el entorno, estas prevalecen sobre el código incorporado. Data Fiscal no habilita la API de facturación.

### Controles técnicos y operación

- [ ] Probar con dos cuentas que solo sus titulares puedan ver pedidos, direcciones y comprobantes, y que las rutas administrativas rechacen usuarios no autorizados.
- [ ] Verificar en el panel de entorno de Hostinger que `PASSWORD_RESET_HMAC_SECRET` esté configurado antes de desplegar y que el mismo valor persista en reinicios y redespliegues, sin exponerlo en los logs.
- [ ] Probar que el servidor recalcula precios, descuentos, envío y stock, que no acepta importes modificados por el navegador y que las notificaciones de pagos repetidas no duplican efectos.
- [ ] Comprobar HTTPS y cookies `HttpOnly`, `Secure` y `SameSite` en producción, y que `.env`, respaldos y datos privados no se sirvan por HTTP.
- [ ] Revisar el límite de solicitudes en el entorno real y la validación de imágenes: el código limita formatos declarados y tamaño, pero no verifica la firma binaria del archivo.
- [ ] Documentar o implementar, según corresponda, historial de cambios de precios y stock, reembolsos, notas de crédito y evidencia/versionado de aceptación de términos. El checkout comprueba la aceptación, pero el esquema actual no guarda su versión o fecha por separado.
- [ ] Configurar copias de seguridad de **MySQL/MariaDB** y de la carpeta persistente de imágenes mediante el mecanismo del proveedor o herramientas autorizadas; cifrarlas y probar una restauración en una base y carpeta aisladas. `scripts/backup-production.ps1` copia SQLite y archivos: **no respalda la base MySQL de producción**.
- [ ] Conservar y revisar constancias fiscales, comprobantes emitidos, compras a proveedores, liquidaciones de Mercado Pago, extractos, registros de ventas y devoluciones y documentación de privacidad según corresponda.
