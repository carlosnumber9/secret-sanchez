# Operación y despliegue

## Topología documentada

- **Vercel:** ejecuta Astro SSR y sirve assets estáticos.
- **Supabase Cloud:** autenticación y Postgres.
- **Gmail SMTP:** email transaccional mediante cuenta Gmail existente; Resend conserva únicamente compatibilidad de callbacks históricos.
- **Kapso:** plantillas de WhatsApp y webhooks de entrega.

El único proyecto de despliegue de esta aplicación es `carlos-projects-fa17cb11/secret-sanchez-2amj`, conectado a `carlosnumber9/secret-sanchez`, con `main` como rama de Production. Su dominio canónico es `https://secret-sanchez-2amj.vercel.app`.

La identidad del proyecto está versionada en `vercel.project.json` (identificadores públicos, sin credenciales). Ejecutar `npm run vercel:link` en cada checkout antes de utilizar Vercel CLI: escribe `.vercel/project.json`, ignorado por Git, sin crear proyectos ni desplegar. Los despliegues automáticos por Git dependen de la conexión configurada en Vercel.

El proyecto anterior sin sufijo queda fuera de la topología y puede retirarse desde Vercel una vez revisada cualquier configuración remota que se desee conservar. El repositorio y el icono de los correos ya no dependen de su dominio. Borrarlo no migra sus variables al proyecto conservado: Gmail requiere `GMAIL_USER` y `GMAIL_APP_PASSWORD` en este último y un nuevo despliegue tras configurarlas. Consultar siempre los logs del proyecto `secret-sanchez-2amj`.

En Production, `APP_URL` debe coincidir con el dominio canónico; en desarrollo y Preview, `PRODUCTION_APP_URL` debe referenciarlo y `APP_URL` debe conservar un origen independiente. Si hay callbacks o URLs permitidas en Supabase, Gmail/Resend o Kapso, revisar también su configuración externa: no se actualiza al editar este repositorio. Production tiene aplicadas las migraciones `0008`–`0012`; otros entornos pueden requerir su aplicación autorizada para habilitar funciones respaldadas por tablas opcionales.

El 10 de diciembre de 2026 se corrigió `APP_URL` de Production en Vercel para usar el dominio canónico, separándolo de la variable de Preview sin modificar el valor de esta última. El cambio requiere un nuevo despliegue para entrar en vigor. Los correos ya enviados no se actualizan: si su enlace apunta al antiguo `secret-sanchez.vercel.app`, sustituir únicamente el origen por `https://secret-sanchez-2amj.vercel.app`, conservando `/r` y el fragmento completo. Esto no regenera ni reactiva tokens: un enlace revocado sigue siendo inválido. No reenviar mensajes automáticamente.

## Entornos

La configuración histórica compartía Supabase. El código exige ahora proyectos independientes para desarrollo y Preview y rechaza las conexiones compartidas. El aislamiento real queda pendiente de provisionamiento y configuración por el propietario. Durante aquella actualización no se exportaron datos ni se modificaron secretos remotos. La consolidación posterior autorizada se describe al final de este documento.

## Configuración de Vercel

1. El runtime de Production observado es Node.js 24.x. `.nvmrc` y `package.json` aún declaran 22.23.4; alinear ambas declaraciones con el runtime queda pendiente. Mantener Astro como preset, `npm ci` y `npm run build`.
2. Configurar proyectos Supabase, credenciales y claves de cifrado independientes para Production y Preview. En Preview añadir referencias no secretas `PRODUCTION_SUPABASE_URL` y `PRODUCTION_APP_URL`.
3. Definir `APP_URL` como origen canónico de cada entorno; Production conserva su dominio y Preview debe tener uno distinto.
4. Mantener habilitado Email/Password y deshabilitar `Allow new users to sign up` en Supabase Auth.
5. Verificar que las variables privadas no se exponen al cliente.
6. Mantener una clave `REVEAL_TOKEN_ENCRYPTION_KEY` independiente por entorno, compartida solo entre instancias de ese entorno.
7. Ejecutar migraciones antes de habilitar código que dependa de ellas.

Para funciones serverless, `DATABASE_URL` debe usar una conexión compatible con el pooler de transacciones de
Supabase. El cliente Drizzle desactiva prepared statements y limita conexiones.

GSAP se incluye en el bundle SSR mediante `vite.ssr.noExternal`. No externalizarlo: la importación nombrada desde su paquete CommonJS puede fallar en Vercel antes de renderizar `/r`, devolviendo un 500 vacío que algunos navegadores descargan como `r.txt`. Tras publicar cambios de revelación, comprobar `GET /r` sin token: debe devolver 200 y `Content-Type: text/html`, sin `Content-Disposition`. Esta comprobación no abre ningún regalo.

## Migraciones

Drizzle es la única autoridad. Revisar manualmente el SQL, hacer backup y aplicar `npm run db:migrate` una sola vez
antes de desplegar código dependiente. No se ejecutan migraciones durante el build.

No usar `db:push` en producción como procedimiento habitual.

Antes de aplicar la migración que hace único `admin_users.auth_user_id`, ejecutar una comprobación de solo lectura y
confirmar que no devuelve filas:

```sql
SELECT auth_user_id, count(*)
FROM admin_users
WHERE auth_user_id IS NOT NULL
GROUP BY auth_user_id
HAVING count(*) > 1;
```

## Migración a contraseña

El cambio se realiza sobre los usuarios existentes de Supabase; no se deben recrear cuentas ni cambiar sus UUID.

1. Hacer backup, confirmar que la consulta de duplicados no devuelve filas y aplicar la migración revisada.
2. Mantener desplegada temporalmente la versión anterior mientras se preparan las credenciales.
3. Para cada UUID ejecutar `npm run admin:set-password -- --user-id <uuid>` y escribir dos veces la contraseña.
4. El comando carga `PUBLIC_SUPABASE_URL` desde `.env.local` o `.env`. La clave administrativa se toma primero de
   `SUPABASE_SECRET_KEY`, después de `SUPABASE_SERVICE_ROLE_KEY` y, si ninguna existe, se solicita de forma oculta.
5. Desplegar el login por contraseña.
6. Verificar el acceso de cada administrador y que `auth_user_id` haya quedado enlazado.
7. Deshabilitar el signup público en Supabase.

La actualización de contraseña puede revocar las sesiones del usuario afectado. El código no borra las sesiones
existentes durante el despliegue, pero cada administrador debe estar preparado para autenticarse de nuevo. El mismo
comando es el procedimiento de recuperación mientras no exista autoservicio.

## Proveedores

### Supabase

- Mantener habilitado el proveedor Email/Password y bloqueado el signup público.
- Crear el usuario y su fila de `admin_users` de forma controlada.
- Asignar y restablecer contraseñas exclusivamente por UUID con el comando administrativo.
- Revisar la política de fortaleza y protección de contraseñas.
- Verificar RLS y grants.
- Activar backups apropiados al valor de los datos.

### Gmail SMTP

1. Preparar una cuenta Gmail remitente con verificación en dos pasos y una contraseña de aplicación. No usar la contraseña principal. La disponibilidad de contraseñas de aplicación depende de la configuración de seguridad de Google.
2. Guardar `GMAIL_USER` (dirección completa) y `GMAIL_APP_PASSWORD` como secretos de servidor en Production. Se aceptan los espacios de agrupación de la contraseña al copiarla. Las variables no se imprimen ni se envían al cliente.
3. Redesplegar para que la función utilice las nuevas variables. El envío usa `smtp.gmail.com:465`, TLS y el nombre visible «Secret Sánchez». No requiere dominio propio, DNS ni plantillas alojadas en Resend.
4. Comprobar una entrega seleccionada en Preview con autorización operativa y destinatarios seguros. Las pruebas automatizadas no usan Gmail real.
5. Buscar `provider.email.*` con `provider=gmail` y `provider.result`: un rechazo incluye `smtpStatus` y, cuando es conocido, `smtpCommand`; no contiene el texto SMTP ni contactos. `535` suele indicar autenticación; `4xx` es rechazo temporal. Consultar la respuesta completa únicamente en el proveedor cuando sea necesario.
6. Una aceptación SMTP se guarda como `sent`. Gmail no tiene el webhook de entrega de Resend; la apertura del enlace sigue siendo independiente. Revisar Gmail (Enviados y avisos de devolución) antes de reenviar resultados inciertos.

El código espera a completar cada envío y cancela su conexión mediante `AbortSignal` a los 20 segundos. Los puertos 465 y 587 están permitidos en Vercel; se usa 465 con TLS implícito. Las cuotas y filtros antispam de Gmail siguen aplicándose. No configurar una clave Resend como sustituto: no existe fallback de envío a Resend.

`RESEND_WEBHOOK_SECRET` es opcional y solo permite procesar callbacks históricos de `/api/webhooks/resend`. `RESEND_API_KEY` ya no se lee. El cambio no reenvía el histórico ni modifica datos de aplicación.

Referencias: [SMTP de Gmail](https://developers.google.com/workspace/gmail/imap/imap-smtp), [contraseñas de aplicación](https://support.google.com/accounts/answer/185833?hl=es) y [SMTP en Vercel](https://vercel.com/kb/guide/sending-emails-from-an-application-on-vercel).

### Kapso

El código está integrado, pero la operación requiere una plantilla aprobada con nombre y URL como parámetros del cuerpo, las variables `KAPSO_*` y un webhook de teléfono registrado contra `/api/webhooks/kapso` para `whatsapp.message.sent`, `delivered`, `read` y `failed`. En Preview, las ediciones usan siempre `KAPSO_TEST_RECIPIENT_PHONE`; Production usa teléfonos guardados en el snapshot del sorteo.

## Migración histórica de creación de ediciones

La guía siguiente describe la migración histórica `0003_editions.sql`; no es un procedimiento pendiente ni debe repetirse en la base actual:

1. Crear un backup verificable de Supabase.
2. Contar familias, núcleos, participantes, sorteos, asignaciones y logs.
3. Revisar la conversión de datos según el diseño histórico de aquella migración.
4. Ejecutar la migración una sola vez mediante `npm run db:migrate`.
5. Repetir conteos y abrir un enlace existente controlado.

La migración `0012_great_giant_girl.sql` retiró de `draw_editions` los campos `kind` y `year`, el enum asociado y el índice único por año. Se aplicó en Production el 7 de diciembre de 2026 y conservó las ediciones y los sorteos existentes. El procedimiento, las verificaciones y los límites de rollback están en [release y recuperación](./release-recovery.md).

## Migración de bebés y unidades

`0005_past_winter_soldier.sql` debe aplicarse después de `0004`. Añade snapshots de unidades, generaliza el regalador de una asignación, incorpora bebés y representantes y habilita `read`. Antes de aplicarla comprobar duplicados no nulos de `notification_logs.provider_message_id`; después validar conteos y marcar los bebés desde `/familia` o mediante una actualización transaccional equivalente.

## Migración de estados de edición

`0007_flat_dragon_man.sql` convierte cualquier edición legacy en `draft` a `ready`, cambia el valor por defecto a `ready` y elimina `draft` del enum. Aplicarla antes de desplegar el código que solo reconoce los cuatro estados vigentes. Después, comprobar que ninguna edición quedó fuera de `ready`, `drawn`, `sent` o `archived`.

## Observabilidad

El servidor emite JSON estructurado y correlacionado para Runtime Logs de Vercel. El contrato, la identidad, el
inventario de rutas/operaciones, los niveles y los procedimientos de investigación viven en [observabilidad](./observability.md).

`X-Request-Id` identifica la petición de aplicación; `errorId` identifica el diagnóstico técnico. `LOG_LEVEL=info`
es el valor por defecto; `debug` añade detalle acotado de repositorios, bloqueos y transacciones. Los éxitos de las
mutaciones transaccionales se registran después del commit. No se registran cuerpos, contactos, SQL, credenciales,
tokens, enlaces secretos ni parejas del sorteo.

La conservación depende del plan de Vercel. No se ha configurado archivo externo ni verificado la operación remota.

## Backups y recuperación

Procedimiento y evidencia sintética y de la operación autorizada de Production en [release y recuperación](./release-recovery.md). El backup operativo no incluye Auth, Storage ni configuración de proveedores.

Antes del uso familiar real debe verificarse:

- Política de backups de Supabase.
- Restauración probada o procedimiento documentado.
- Exportación de participantes antes del sorteo.
- Capacidad de recuperar estados sin recuperar tokens en claro.

Si los tokens se pierden, la recuperación correcta es regenerar de forma explícita e invalidar el sorteo anterior,
no intentar derivarlos desde sus hashes.

## Checklist de release

- Build y pruebas completados.
- Migraciones revisadas y aplicadas.
- Administrador inicial verificado.
- Email/Password habilitado y signup público deshabilitado en Supabase.
- Contraseñas asignadas a los UUID administrativos.
- `APP_URL` correcto.
- RLS/grants revisados.
- Cuenta remitente Gmail y contraseña de aplicación configuradas; una entrega de prueba autorizada comprobada.
- Sorteo real probado con un grupo ficticio.
- Enlaces entregados antes de descartar tokens.
- Reintentos e idempotencia comprobados.
- Logs sin información sensible.
- Rollback definido.
- Documentación y roadmap actualizados.

## Incidentes

### Enlace expuesto

Invalidar el sorteo o token afectado según la política vigente, generar uno nuevo, comunicarlo por canal seguro y
revisar logs sin copiar el token.

### Envíos duplicados

Detener reintentos, identificar asignaciones afectadas, conservar evidencias del proveedor y corregir la clave de
idempotencia antes de reanudar.

### Sorteo parcial

No completar asignaciones manualmente. Marcar la ejecución como fallida, revertir o invalidar el registro parcial y
repetir mediante el flujo transaccional.

## Alcance de esta actualización

La actualización de mantenimiento anterior fue solo código y no aplicó migraciones. Después, una operación con autorización independiente aplicó `0008`–`0012` a Production tras backup cifrado, restauración local exacta y ensayo de la secuencia completa. El resultado y sus límites se documentan en [release y recuperación](./release-recovery.md#evidencia-operativa-de-production--7-de-diciembre-de-2026). No se enviaron mensajes ni se cambiaron cuentas de Auth, secretos remotos, contactos o sorteos. La separación de proyectos de desarrollo/Preview y la verificación operativa de proveedores siguen pendientes.

## Cambio de topología pendiente

Provisionar proyectos vacíos para desarrollo y Preview, aplicar el schema revisado exclusivamente en esos proyectos autorizados y crear identidades/datos ficticios. No clonar el censo ni los usuarios de Production. Configurar las referencias públicas de Production permite que las guardas rechacen errores de destino; no facilita sus claves privadas a Preview. Los builds no ejecutan migraciones. Todas las ediciones no productivas redirigen email y WhatsApp a sus destinatarios seguros configurados; si falta el destinatario del canal usado, el envío falla de forma cerrada.

## Consolidación de la familia compartida

Todos los administradores autorizados comparten una única familia y sus ediciones. `owner_admin_id` conserva el creador histórico, sin limitar permisos. El código no borra familias al desplegarse ni cambia cuentas de Supabase.

La herramienta `scripts/consolidate-family.ts` requiere autorización operativa explícita y tres fases separadas. No usa el migrador ni aplica SQL pendiente. Los identificadores y destinos reales se proporcionan por terminal y nunca se guardan en el repositorio.

1. `--mode backup`: indicar `--keep-family-id`, `--remove-family-ids` (lista separada por comas), `--expected-project-ref`, `--expected-app-origin` y `--recovery-dir`. Comprueba que Auth, Postgres y el origen coinciden con el destino autorizado y que la selección incluye exactamente las familias existentes. Bloquea brevemente escrituras durante la copia, exporta los esquemas `public` y `drizzle` con `pg_dump` y guarda dump y snapshot de datos cifrados con AES-256-GCM. Genera una clave de recuperación independiente, con permisos privados. No modifica filas.
2. `--mode verify --recovery-dir ...`: definir `RESTORE_DATABASE_URL` con una base local vacía terminada en `_test`. Restaura la copia con `pg_restore`, compara todas las filas públicas con el snapshot y marca la copia como verificada. Solo escribe en esa base local. `PG_BIN` permite indicar el directorio de herramientas PostgreSQL compatibles con la versión del servidor.
3. `--mode apply`: repetir exactamente la selección, destino y directorio de la primera fase. Requiere la copia restaurada y comprueba que cuentas y datos familiares no han cambiado desde ella. Borra únicamente las familias descartadas y sus dependencias mediante las claves foráneas existentes, dentro de una transacción. Compara el resultado con el grafo esperado: preserva byte a byte los valores del censo, edición, snapshots, asignaciones, tokens y logs de la familia elegida, además de las cuentas. Ante cualquier diferencia hace rollback. Los contadores y eventos de auditoría independientes no se eliminan.

Ejecutar con `node --import tsx scripts/consolidate-family.ts ...`. No colocar claves, copias ni dumps en carpetas versionadas; `.recovery/` está ignorado por Git. Conservar `database.enc` y `recovery.key` de forma privada hasta acordar su retirada. La copia cubre datos y schema de aplicación; no exporta `auth`, Storage ni credenciales de proveedores. La clave de revelación original sigue siendo necesaria para descifrar enlaces restaurados.

Para recuperación, descifrar la copia en memoria y restaurarla primero en una base local vacía. No restaurar sobre Production sin revisar los cambios posteriores a la copia. Después de consolidar y desplegar, comprobar `/`, `/familia` y las vistas de edición con dos administradores. La comprobación no debe enviar notificaciones, revelar receptores ni regenerar intentos.
