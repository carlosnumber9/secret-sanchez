# Estado actual

Última revisión documental: **29 de noviembre de 2026**.

## Implementado en código

- Astro 7 SSR, React Islands y Node 22.23.4; dependencias acotadas y lockfile reproducible.
- Login y logout de Supabase SSR; autorización por UUID y registro en `admin_users`. Una única familia y sus ediciones son comunes a todos los administradores; el creador histórico no restringe el acceso.
- Historial de ediciones en `/`, censo permanente en `/familia` y configuración, reparto y envíos por edición.
- Borrado permanente de cualquier edición desde la papelera de su tarjeta, con confirmación y actualización del listado sin recarga. Elimina configuración e histórico e invalida enlaces, conservando censo, otras ediciones y auditoría; explicado también en `/ayuda`.
- Guardado inmediato del censo familiar por acción, con contactos al perder foco y nombres mediante tick. Peticiones serializadas, revisión de concurrencia y actualización transaccional exclusiva de diferencias; sin botón de guardado global.
- Adultos con roles por edición; bebés receptores sin contacto y representantes de núcleos.
- Reglas editables: evitar mismo núcleo y exclusiones dirigidas. Configuración bloqueada con intento vigente o edición archivada.
- Emparejamiento bipartito acotado, validación independiente y generación transaccional con un único intento vigente.
- Revocación, snapshots y contador de intentos conservado incluso al borrar el histórico.
- Tokens con hash SHA-256 y ciphertext AES-256-GCM; fragmento retirado del navegador y reintento de revelación en memoria.
- Reservas idempotentes de notificación, lotes reanudables de cuatro mensajes, concurrencia dos y gestión de resultados inciertos.
- Email mediante Gmail SMTP con contraseña de aplicación, TLS, plantilla de marca y límite total de 20 segundos; no requiere dominio propio.
- Webhooks firmados de Kapso y compatibilidad con callbacks históricos de Resend; transiciones atómicas. Gmail confirma aceptación SMTP, no entrega al buzón.
- Cabeceras privadas, CSP de producción, comprobación de origen y límites HTTP.
- Guardas de aislamiento por entorno y destinatarios seguros fuera de Production; provisionamiento externo pendiente.
- Fondo WebGL diferido, alternativa SVG y consultas específicas por pantalla.
- Smoke SSR y simulacro de restauración sintética; ver [evidencia de actualización](./maintenance-2026-11.md).
- CI con Node 22, PostgreSQL 17 efímero, unitarias, integración, build, comprobación de schema y auditoría de dependencias.

## Preparado, pendiente de activación

Los SQL se versionan y se prueban únicamente en PostgreSQL local con datos sintéticos. La actualización de mantenimiento anterior no aplicó migraciones ni creó copias de datos reales. La consolidación de familias autorizada posteriormente es una operación de datos independiente, con copia cifrada y restauración verificada; no aplica estos SQL pendientes.

- `0008`: RLS y revocación de acceso público a tablas de aplicación.
- `0009`: índices administrativos.
- `0010`: límites compartidos entre funciones. Sin tabla se usa memoria por instancia, sin garantía global.
- `0011`: auditoría persistente. Sin tabla se emite aviso técnico y las copias históricas se muestran desconocidas.
- La documentación anterior registró `0005` y `0006` como aplicadas. Eso no prueba el estado actual del entorno; `0007` normaliza estados legacy. El operador debe reconciliar el journal antes de cualquier migración futura.
- Prueba real autorizada de Gmail tras desplegar y configurar `GMAIL_USER` y `GMAIL_APP_PASSWORD`; no se han consultado credenciales remotas ni enviado correos reales en esta actualización.
- Credenciales, plantilla aprobada y webhook de Kapso.
- Confirmar los destinatarios seguros de cada entorno no productivo antes de usarlo para validar entregas.

## Límites y decisiones pendientes

- No se han modificado variables remotas ni verificado el despliegue automático que pueda disparar Git.
- Las pruebas aisladas no prueban la configuración real de Auth, dominio de email o plantilla de WhatsApp.
- Un envío aceptado puede rebotar después; el panel refleja el fallo y el estado `sent` conserva el hito histórico.
- El organizador puede obtener cualquier enlace autorizado. Revocar no borra información ya vista.
- Falta acordar retención de auditoría y expiración de enlaces. Todos los administradores autorizados tienen los mismos permisos sobre los datos compartidos.
- El aislamiento de datos de desarrollo/Preview requiere configuración independiente; ver [operación](./operations.md).

## Observabilidad del servidor (23 de noviembre de 2026)

Implementados contexto por petición, identidad verificada, operaciones/etapas y diagnóstico seguro con logs JSON.
Inventario y límites en [observabilidad](./observability.md). Sin telemetría de navegador ni histórico externo.
La comprobación manual en Vercel Preview continúa pendiente; esta actualización no certifica la configuración remota.

## Familia compartida (23 de noviembre de 2026)

Todos los administradores registrados tienen acceso al mismo censo y las mismas ediciones, con su propia identidad en las operaciones. La creación inicial impide abrir espacios separados por cuenta. La consolidación operativa autorizada conservó íntegramente el censo seleccionado y su edición, contactos, reparto y logs; eliminó la familia alternativa y sus dependencias, manteniendo las cuentas de acceso.

La copia de los esquemas de aplicación se cifró y se restauró en PostgreSQL local antes del borrado. Se compararon todas las filas públicas con fechas normalizadas a UTC; la transacción de limpieza comprobó los valores completos del grafo conservado y de las cuentas antes de confirmar. No se aplicaron migraciones ni se enviaron notificaciones. Procedimiento en [operación](./operations.md#consolidación-de-la-familia-compartida).

## Gmail SMTP (27 de noviembre de 2026)

El envío activo usa Gmail en lugar de Resend. Las plantillas HTML y texto de `emails/` están integradas y se incluyen explícitamente en la función de Vercel. El remitente es la cuenta configurada; Production envía a los contactos de los snapshots del sorteo y todo entorno no productivo redirige obligatoriamente a los destinatarios seguros configurados.

Los rechazos SMTP `4xx` permiten reintentar tras una espera; los `5xx` quedan fallidos. Una desconexión o timeout sin confirmación conserva el intento como pendiente y el panel muestra «Resultado incierto». No se recuperan automáticamente intentos inciertos antiguos. Tras revisar el buzón del remitente, el administrador puede crear un reenvío seleccionado con una clave nueva. La migración no modifica schema, reparto ni contactos.
