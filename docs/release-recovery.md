# Release y recuperación

Revisado el 8 de diciembre de 2026. Este documento registra evidencia local y las operaciones de Production ya completadas; no constituye autorización permanente para futuras copias, restauraciones, migraciones o acciones sobre servicios reales.

## Evidencia local

- Unitarias, integración PostgreSQL, build SSR y comparación de schema/snapshots.
- `test:ssr`: ejecuta el handler compilado con Auth sintético y conexión local; comprueba login, revelación, hashes de scripts inline en CSP, privacidad, acceso sin sesión, origen ajeno y cuerpo excesivo.
- `test:recovery`: crea dos bases locales vacías con nombres aleatorios terminados en `_test`, migra una, inserta exclusivamente fixtures y restaura en la otra. Compara las 16 tablas y journal, descifra tokens con una clave sintética y comprueba RLS. La copia de fixtures y su cifrado AES-256-GCM permanecen en memoria; no se escriben archivos ni claves. Ambas bases se eliminan al finalizar.
- El simulacro no exporta la base indicada en `TEST_DATABASE_URL`: solo la usa para crear las bases efímeras. No carga `.env` y rechaza hosts externos.
- Validación final de código: 150 unitarias, 47 de integración, build, smoke SSR, `db:check` y recuperación sintética de 16 tablas; todas pasaron. Node local 24.22.3 y runtime Vercel 24.x. `.nvmrc`/`package.json` aún declaran Node 22.23.4; alinear esa declaración queda pendiente.

```bash
# PostgreSQL local dedicado; requiere permiso de crear bases y roles.
export TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:5432/secret_sanchez_test'
npm run test:integration
npm run build
npm run test:ssr
# pg_dump y pg_restore deben ser compatibles con el servidor (verificado con 17).
# Si no están en PATH, exportar PG_BIN con su directorio.
npm run test:recovery
```

Estos comandos no certifican backups de Supabase, recuperación de Auth, configuración de Vercel ni entregas reales. RPO y RTO de producción siguen pendientes de acuerdo y de una prueba autorizada; la duración local no es una estimación válida de recuperación real.

## Evidencia operativa de Production — 7 de diciembre de 2026

La operación recibió autorización explícita e incluyó backup cifrado de `public` y `drizzle`, restauración exacta local de las 14 tablas públicas y el journal, y ensayo de `0008`–`0012` sobre esa restauración antes de tocar Production. El despliegue staged quedó `READY`; después se detuvo temporalmente el dominio canónico, se bloquearon las tablas existentes, se cotejaron con el backup y se aplicó la secuencia oficial de SQL y journal dentro de una transacción.

La verificación confirmó 13 entradas en el journal; los valores de las 14 tablas públicas existentes no cambiaron, salvo la retirada de `draw_editions.kind` y `draw_editions.year`. Se conservaron las tres ediciones (dos `ready`, una `sent`), sus nombres, sorteos, snapshots, tokens, logs y contactos. Las tablas nuevas de límites/auditoría estaban vacías al commit. RLS quedó activa y `anon`/`authenticated` sin grants sobre tablas de aplicación. Se promovió el despliegue preparado y se reanudó el dominio.

Tras la promoción, health y página de login respondieron `200`, la API administrativa sin sesión `401` y la raíz redirigió a login (`302`). Esto no prueba un login con credenciales, apertura de revelaciones ni configuración de proveedores. No se enviaron notificaciones, ni se alteraron Auth, secretos remotos, contactos o sorteos. La copia cifrada/restauración no incluye Auth, Storage ni configuración de proveedores; la copia y su clave permanecen bajo custodia privada, no en esta documentación.

## Preparación de una release operativa futura

### Aportaciones infantiles individuales — 8 de diciembre de 2026

Validación independiente: 163 unitarias, 49 de integración, build SSR sin errores, smoke SSR, `db:check`, recuperación sintética de quince tablas y comprobación de whitespace. Se comprobó en navegador un reparto sintético con cinco núcleos, seis bebés y doce regaladores infantiles: doce encargos adultos y doce infantiles, sin notificaciones ni aperturas. El ojo mostró y ocultó el receptor sin añadir peticiones. Se observaron avisos CSP de estilos durante la navegación de la sesión instrumentada; no se certifica ausencia de avisos de consola.

La operación autorizada creó una copia cifrada de `public` y `drizzle`, verificó su restauración local exacta y ensayó `0013`. También se verificó con fixtures que los intentos colectivos antiguos se eliminan con sus dependencias y conservan el contador, mientras los intentos adultos permanecen. La migración real confirmó catorce entradas del journal, RLS y ausencia de grants para `anon`/`authenticated`. Se conservaron censo, contactos, tres ediciones, tres intentos, doce asignaciones y cuarenta y un logs; el destino no tenía asignaciones colectivas. No se fusionaron ediciones ni se enviaron mensajes reales. La publicación Git no acredita por sí misma el estado de un despliegue Vercel.

### Procedimiento para una operación posterior

1. Registrar SHA, despliegue anterior conocido, proyecto de destino, responsable y ventana. Seleccionar explícitamente Production o el proyecto independiente de Preview. No copiar claves productivas a Preview.
2. Revisar SQL pendiente contra el journal real. No reejecutar `0000` sobre tablas existentes ni insertar marcas de migración para silenciar divergencias. Resolver primero cualquier baseline incierta con el propietario.
3. Obtener autorización explícita independiente para cada futura copia, restauración o migración, con alcance, custodio y destino definidos. La autorización del 7 de diciembre no se extiende a operaciones posteriores.
4. Verificar la disponibilidad y retención del backup del proveedor, incluida recuperación a un proyecto aislado. Conservar aparte las claves de cifrado de los enlaces y configuración externa; restaurar tablas no restaura secretos de despliegue.
5. En una restauración autorizada, comparar conteos e invariantes, journal, índices, restricciones, RLS y acceso del rol servidor. Comprobar Auth y UUID administrativos; mantener desactivados envíos y webhooks hasta reconciliar estados.
6. Solo después aplicar una vez el SQL aprobado con el contexto correcto y `npm run db:migrate`. Nunca migrar en el build ni usar `db:push` como procedimiento de producción.
7. Desplegar y comprobar health, login/logout y acceso no autorizado. En Preview, validar entregas con los destinatarios seguros configurados; Production usa siempre los contactos del snapshot.

La [documentación de backups de Supabase](https://supabase.com/docs/guides/platform/backups) describe disponibilidad y recuperación según plan. [Restaurar a otro proyecto](https://supabase.com/docs/guides/platform/clone-project) requiere revisar aparte archivos Storage, funciones, ajustes de Auth y claves API: no asumir que una restauración de base replica toda la configuración. No se ha consultado ni cambiado el plan contratado del proyecto.

## Estado de las migraciones

| Migración | Efecto | Comprobación del operador |
| --- | --- | --- |
| `0008` | RLS y revocación de grants públicos | El rol servidor conserva acceso y anon/authenticated no leen tablas. |
| `0009` | Índices administrativos | Revisar duración, bloqueo y espacio según tamaño real. |
| `0010` | Contadores compartidos de peticiones | Tabla presente, RLS y límite compartido entre instancias. |
| `0011` | Eventos administrativos persistentes | Eventos nuevos se guardan; definir retención y acceso operativo. |
| `0012` | Elimina `draw_editions.year`, `draw_editions.kind`, el enum `edition_kind` y el índice único asociado; reconstruye el índice de historial | Ediciones y sorteos existentes se conservan; no cambia los snapshots. Requiere el nuevo código, promovido tras aplicar la migración. |
| `0013` | Aportaciones infantiles individuales y tipo de encargo; elimina representantes y unidades regaladoras | Borra intentos con asignaciones colectivas antiguas y sus dependencias, conservando el contador; no fusiona ediciones. El código anterior deja de ser compatible. |

`0008`–`0012` están aplicadas en Production y su secuencia fue ensayada contra la restauración local verificada. Sin `0010`, el límite sería por memoria de instancia; sin `0011`, la auditoría persistente no existiría. Las migraciones anteriores no se reescribieron.

## Rollback del código

1. Detener nuevos envíos mientras se evalúa el incidente. Conservar IDs y estados del proveedor sin copiar enlaces ni destinatarios a logs.
2. Elegir el despliegue anterior conocido en Vercel y verificar su compatibilidad con el schema y variables actuales antes de promoverlo. [Instant Rollback](https://vercel.com/docs/instant-rollback) restaura un despliegue; en esta app las migraciones son manuales y no se revierten al cambiar código.
3. Conservar tablas, índices, auditoría y contadores aditivos. No deshabilitar RLS ni devolver grants públicos para recuperar una versión.
4. El despliegue previo a `0012` lee `draw_editions.kind` y `draw_editions.year`, ya eliminados en Production; promoverlo sin restaurar compatibilidad rompería las lecturas/escrituras de ediciones. No hay `down` automático: volver a una versión incompatible requiere restaurar columnas y valores mediante un plan revisado con backup verificado y autorización explícita. Un despliegue anterior a `0007` también puede ser incompatible con estados normalizados.
   Después de `0013`, tampoco es compatible el código que lee representantes, `draw_islands` o `giver_island_id`. Su rollback requiere un plan de restauración explícito, no solo volver a un despliegue anterior.
5. Volver a comprobar acceso, enlace controlado y destinatarios seguros del entorno no productivo. No reenviar automáticamente mensajes ya aceptados o de resultado incierto.

Si se restaura una base a un punto anterior, mensajes ya entregados siguen existiendo fuera de la app y enlaces revocados podrían volver a estar vigentes. Reconciliar esos intentos antes de reabrir revelaciones o envíos. Nunca derivar tokens desde hashes; sin ciphertext y clave original debe revocarse y regenerarse bajo decisión explícita.

## Activación de proveedores pendiente

- Supabase: Email/Password, signup deshabilitado, usuarios autorizados, RLS/grants efectivos y recuperación comprobada.
- Gmail: `GMAIL_USER` y `GMAIL_APP_PASSWORD` en el entorno correcto; contraseña de aplicación independiente de la contraseña principal. Probar una entrega autorizada en Preview con `NOTIFICATION_TEST_EMAIL`. SMTP acredita aceptación, no entrega al buzón. El webhook de Resend se conserva solo para el histórico.
- Kapso: credenciales, número, idioma, plantilla aprobada y webhook `/api/webhooks/kapso` con firma.
- Vercel: runtime actual Node 24.x; revisar la discrepancia con Node 22.23.4 declarado en `.nvmrc`/`package.json`, además de `npm ci`, contextos separados y `APP_URL`. No descargar variables descifradas para documentar el inventario.

Registrar el resultado sin credenciales ni contactos. La evidencia local no sustituye esta verificación de servicios reales.
