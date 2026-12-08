# Estado actual

Última revisión documental: **8 de diciembre de 2026**.

## Implementado en código

- Astro 7 SSR y React Islands. El despliegue actual usa Node 24.x y la validación local Node 24.22.3; `.nvmrc` y `package.json` aún declaran Node 22.23.4, por lo que queda pendiente alinear la versión declarada.
- Login y logout de Supabase SSR; autorización por UUID y registro en `admin_users`. Una única familia y sus ediciones son comunes a todos los administradores; el creador histórico no restringe el acceso.
- Historial de ediciones en `/`, censo permanente en `/familia` y configuración, reparto y envíos por edición.
- Historial en tabla y borrado permanente de cualquier edición desde la papelera de su fila, con confirmación y actualización del listado sin recarga. Elimina configuración e histórico e invalida enlaces, conservando censo, otras ediciones y auditoría; explicado también en `/ayuda`.
- Dos fases compartidas por edición: Participantes y Estado del reparto, esta última deshabilitada sin intento vigente. Generación junto a participantes y ruta `/sorteo` de compatibilidad que solo redirige.
- Guardado automático de casillas por unidad, con bloqueo y velo locales; la generación espera a los guardados pendientes. Tablas con cabeceras y nombres fijos, scroll local y detalle móvil de borde a borde.
- Guardado inmediato del censo familiar por acción, con contactos al perder foco y nombres mediante tick. Peticiones serializadas, revisión de concurrencia y actualización transaccional exclusiva de diferencias; sin botón de guardado global.
- Adultos con roles independientes para regalar/recibir entre adultos y regalar a bebés; dos regalos por bebé desde dos núcleos distintos, nunca el propio. Sin representantes.
- Un botón genera ambos repartos atómicamente; el envío requiere una acción posterior confirmada. La tabla administrativa precarga los receptores y permite mostrarlos individualmente mediante un ojo; la ocultación es solo visual.
- Reglas persistidas de mismo núcleo y exclusiones dirigidas, editables por API; el editor está oculto en la interfaz. Configuración bloqueada con intento vigente o edición archivada.
- Emparejamiento bipartito acotado, validación independiente y generación transaccional con un único intento vigente.
- Revocación mediante modal Cancelar/Revertir sin frase escrita ni motivo, snapshots y contador de intentos conservado incluso al borrar el histórico.
- Estado del reparto con una fila y enlace por encargo, adulto o infantil; un adulto puede tener ambos. «Actualizar estados» solo lee datos persistidos, sin envíos, reintentos ni consultas a proveedores. Copia de respaldo auditada sin modificar el estado de entrega.
- Guía protegida `/ayuda` y [recorrido completo](./draw-walkthrough.md) para preparar, generar, enviar, revelar, revertir y distinguir el borrado permanente.
- Tokens con hash SHA-256 y ciphertext AES-256-GCM; fragmento retirado del navegador y reintento de revelación en memoria.
- Reservas idempotentes de notificación, lotes reanudables de cuatro mensajes, concurrencia dos y gestión de resultados inciertos.
- Email mediante Gmail SMTP con contraseña de aplicación, TLS, plantilla de marca y límite total de 20 segundos; no requiere dominio propio.
- Webhooks firmados de Kapso y compatibilidad con callbacks históricos de Resend; transiciones atómicas. Gmail confirma aceptación SMTP, no entrega al buzón.
- Cabeceras privadas, CSP de producción, comprobación de origen y límites HTTP.
- Guardas de aislamiento por entorno y destinatarios seguros fuera de Production; la separación de proyectos externos para desarrollo y Preview sigue pendiente.
- Fondo WebGL diferido, alternativa SVG y consultas específicas por pantalla.
- Smoke SSR y simulacro de restauración sintética; evidencia local y operativa en [release y recuperación](./release-recovery.md).
- CI con Node 22, PostgreSQL 17 efímero, unitarias, integración, build, comprobación de schema y auditoría de dependencias.

## Estado de migraciones de Production

El 8 de diciembre de 2026 se aplicó `0013_individual_baby_gifts.sql`, tras backup cifrado, restauración local exacta y ensayo. Se retiraron los representantes y las unidades regaladoras. Como no existían asignaciones colectivas en el destino, se conservaron las tres ediciones, tres intentos, doce asignaciones y cuarenta y un registros de notificación. El censo, los contactos y las configuraciones existentes se conservaron; el nuevo rol infantil empieza desmarcado y no se fusionaron ediciones. El journal tiene catorce entradas; RLS y ausencia de grants públicos se verificaron. No se generaron repartos ni enviaron mensajes reales durante la operación.

El 7 de diciembre de 2026 se aplicaron en Production las migraciones `0008`–`0012` después de crear un backup cifrado y verificar una restauración local exacta. La restauración y el ensayo de las cinco migraciones se realizaron sobre una copia aislada; la conexión de trabajo local se limitó a la base sintética. La autorización para esta operación fue independiente de la actualización de mantenimiento anterior.

- `0008`: RLS y revocación de acceso público a tablas de aplicación.
- `0009`: índices administrativos.
- `0010`: límites compartidos entre funciones.
- `0011`: auditoría persistente.
- `0012`: retirada de tipo y año de las ediciones, sin borrar ni reclasificar ediciones o sorteos.

La comparación posterior confirmó que las 14 tablas públicas preexistentes conservaron sus valores salvo la retirada de `draw_editions.kind` y `draw_editions.year`. Se preservaron las tres ediciones existentes (dos `ready`, una `sent`), sus nombres, sorteos, tokens, logs y contactos. Las tablas operativas nuevas estaban vacías al confirmar. Se comprobó el journal de trece entradas y que `anon`/`authenticated` no tienen grants de aplicación.

El backup cifrado contiene los esquemas `public` y `drizzle`; fue restaurado y comparado localmente antes de la operación. No es un backup de Auth, Storage ni de configuración de proveedores. La copia permanece bajo custodia privada en `.recovery`; no documentar rutas privadas, claves ni datos de recuperación aquí.

## Comprobaciones operativas realizadas

- El despliegue staged `6eddd2610d66ec68559b1c7ce8f69725c8f164de` quedó en estado `READY` antes de la migración. Tras aplicarla se promovió el despliegue y se reanudó el dominio canónico.
- Health y página de login respondieron `200`; la API administrativa sin sesión respondió `401`; `/` redirigió a login con `302`.
- No se inició sesión con credenciales, no se abrió una revelación, ni se enviaron notificaciones.
- No se modificaron secretos remotos, cuentas de Auth ni contactos; tampoco se regeneraron, revocaron o borraron sorteos.

## Pendiente de activación/verificación

- Validación de proveedores con destinatarios autorizados. No se envió ningún mensaje durante la migración o promoción.
- Credenciales, plantilla aprobada y webhook de Kapso, si se habilita el canal.
- Confirmar los destinatarios seguros de cada entorno no productivo antes de usarlo para validar entregas.

## Límites y decisiones pendientes

- No se modificaron variables remotas en esta operación; se verificaron las respuestas HTTP indicadas tras la promoción.
- Las comprobaciones HTTP no validan login con credenciales ni prueban la configuración de Auth, email o plantilla de WhatsApp.
- Un envío aceptado puede rebotar después; el panel refleja el fallo y el estado `sent` conserva el hito histórico.
- El organizador puede obtener cualquier enlace autorizado. Revocar no borra información ya vista.
- Falta acordar retención de auditoría y expiración de enlaces. Todos los administradores autorizados tienen los mismos permisos sobre los datos compartidos.
- El aislamiento de datos de desarrollo/Preview requiere configuración independiente; ver [operación](./operations.md).

## Observabilidad del servidor (23 de noviembre de 2026)

Implementados contexto por petición, identidad verificada, operaciones/etapas y diagnóstico seguro con logs JSON.
Inventario y límites en [observabilidad](./observability.md). Sin telemetría de navegador ni histórico externo.
La comprobación manual en Vercel Preview y el aislamiento de su proyecto continúan pendientes.

## Familia compartida (23 de noviembre de 2026)

Todos los administradores registrados tienen acceso al mismo censo y las mismas ediciones, con su propia identidad en las operaciones. La creación inicial impide abrir espacios separados por cuenta. La consolidación operativa autorizada conservó íntegramente el censo seleccionado y su edición, contactos, reparto y logs; eliminó la familia alternativa y sus dependencias, manteniendo las cuentas de acceso.

La copia de los esquemas de aplicación se cifró y se restauró en PostgreSQL local antes del borrado. Se compararon todas las filas públicas con fechas normalizadas a UTC; la transacción de limpieza comprobó los valores completos del grafo conservado y de las cuentas antes de confirmar. No se aplicaron migraciones ni se enviaron notificaciones. Procedimiento en [operación](./operations.md#consolidación-de-la-familia-compartida).

## Gmail SMTP (27 de noviembre de 2026)

El envío activo usa Gmail en lugar de Resend. Las plantillas HTML y texto de `emails/` están integradas y se incluyen explícitamente en la función de Vercel. El remitente es la cuenta configurada; Production envía a los contactos de los snapshots del sorteo y todo entorno no productivo redirige obligatoriamente a los destinatarios seguros configurados.

Los rechazos SMTP `4xx` permiten reintentar tras una espera; los `5xx` quedan fallidos. Una desconexión o timeout sin confirmación conserva el intento como pendiente y el panel muestra «Resultado incierto». No se recuperan automáticamente intentos inciertos antiguos. Tras revisar el buzón del remitente, el administrador puede crear un reenvío seleccionado con una clave nueva. La migración no modifica schema, reparto ni contactos.
