# Modelo de datos

Drizzle define el esquema operativo en `src/db/schema.ts`. `0003` introdujo ediciones, `0005` añadió bebés, el antiguo modelo de representantes y unidades sorteadas, y WhatsApp; `0006` añadió el orden persistente de las personas dentro de cada unidad. El modelo actual sustituye los representantes por aportaciones infantiles individuales.

## Familia maestra

### `families`

Censo permanente único y compartido por todos los administradores autorizados. Conserva nombre, slug y personalización; ya no representa un año ni un sorteo. `owner_admin_id` identifica al creador histórico y no restringe el acceso. La creación inicial se serializa y rechaza nuevas familias cuando ya existe una.

### `family_islands`

Núcleos u hogares de una familia. Se utilizan para impedir asignaciones dentro de casa. Un cambio de nombre o composición no modifica snapshots históricos.

### `participants`

Personas maestras con núcleo, nombre, contacto opcional, canal por defecto, `is_baby` y `sort_order`. Un adulto puede existir sin email, teléfono ni canal; una edición solo permite elegir canales respaldados por el contacto correspondiente. La condición de bebé se decide solo en `/familia`; obliga a dejar email, teléfono y canal en `null`. `sort_order` conserva la posición manual dentro de su unidad, mientras que el orden de las unidades es solo visual y no se persiste.

Crear una persona inserta una configuración desactivada en todas las ediciones existentes. Borrar una persona es destructivo y elimina completos todos los intentos donde aparece.

## Ediciones

### `draw_editions`

Edición ordinaria con nombre libre asociada a una familia. Es independiente de otras ediciones y no tiene tipo, año ni regla de unicidad por año. Se crea en `ready` y puede pasar a `drawn`, `sent` o `archived`. La interfaz muestra estos estados como `En preparación`, `Reparto generado`, `Correos enviados` y `Archivada`. El antiguo estado `draft`, heredado del modelo previo a las ediciones, se normaliza a `ready` mediante migración.

### `edition_participants`

Configuración materializada de cada familiar: `enabled`, `can_give` y `can_receive` para el reparto adulto, `can_give_to_babies` independiente, snapshot de `is_baby` y canal automático de la edición. Un bebé activo recibe, no regala en ninguna capa y no tiene canal.

### `edition_island_configs`

Activa o desactiva una unidad. La desactivación prevalece sobre la configuración individual. No contiene representantes.

### `draw_rules` y `exclusion_rules`

Reglas pertenecientes a una edición. `NO_SAME_ISLAND` y las exclusiones dirigidas se resuelven al generar cada intento.

## Intentos y secretos

### `draws`

Intento numerado dentro de una edición. Solo uno puede estar vigente; los anteriores pueden conservarse como `revoked`, con administrador, fecha y motivo de anulación.

### `draw_participants`

Snapshot inmutable por intento con identidad, contacto, canal, núcleo, roles y condición de bebé.

### `assignments`

Encargo entre dos `draw_participants`, clasificado como `adult` o `baby`. Un adulto puede tener un encargo de cada clase, pero no dos infantiles. Cada receptor adulto aparece una vez en el reparto adulto; cada bebé recibe dos encargos de adultos pertenecientes a núcleos distintos. Conserva token cifrado y primera apertura. No existen regaladores colectivos ni snapshots de unidades regaladoras.

### `notification_logs`

Intentos automáticos de email o WhatsApp. La copia de respaldo no crea un log de notificación: emite un evento seguro y, cuando existe la tabla opcional, auditoría persistente.

## Conservación e invalidación

- Revocar un reparto conserva intento, snapshots, asignaciones y logs, pero sus tokens dejan de resolver.
- Borrar una edición elimina permanentemente `draw_editions` y, mediante las cascadas existentes, `edition_participants`, `edition_island_configs`, `draw_rules`, `exclusion_rules`, todos sus `draws`, `draw_participants`, `assignments` y `notification_logs`. Los enlaces dejan de resolver; la familia, sus núcleos, participantes, otras ediciones y la auditoría existente se conservan.
- Borrar una persona elimina íntegramente todos los intentos en los que aparece.
- Borrar un núcleo permite mover sus integrantes o borrarlos aplicando la misma cascada.
- Los números de intento no se renumeran.
- Las APIs públicas solo resuelven tokens de intentos no revocados.

La migración `0012` elimina únicamente `draw_editions.year`, `draw_editions.kind`, el enum `edition_kind` y el índice único asociado; conserva todas las ediciones, sorteos, snapshots, tokens, logs y fechas técnicas. No renombra ni reclasifica ediciones existentes. El índice de historial se reconstruye por `family_id, created_at DESC, id DESC`. Se aplicó en Production el 7 de diciembre de 2026 tras backup cifrado, restauración local verificada y ensayo de la secuencia completa. No ejecutar `db:push` ni editar migraciones históricas.

La migración `0013_individual_baby_gifts.sql` añade `can_give_to_babies` y `assignment_kind`, elimina `draw_islands`, `giver_island_id` y el campo de representante de las unidades. Antes de borrar intentos con asignaciones colectivas antiguas conserva su contador; esos intentos y sus asignaciones/logs se eliminan por cascada y sus ediciones vuelven a `ready`. Los intentos adultos sin asignaciones colectivas se conservan. Los roles infantiles nuevos empiezan desmarcados: no fusiona ediciones ni deduce selecciones de adultos a partir de sus roles anteriores. Se aplicó en Production el 8 de diciembre de 2026 tras backup cifrado y ensayo; no se borraron intentos porque el destino no contenía asignaciones colectivas.

## Migraciones

Los SQL y snapshots se versionan en `drizzle/` y nunca se ejecutan durante el build. La topología histórica compartía Supabase; el código exige ahora separación por entorno. Toda migración operativa necesita destino explícito, backup autorizado y validación de conteos antes y después.

La migración `0009_administrative_indexes.sql` añade índices para censo ordenado, historial de ediciones, reglas, referencias de participantes y último intento de notificación. No cambia datos ni contratos. Las consultas de impacto agregan sobre intentos distintos antes de contar asignaciones y logs, evitando multiplicación de filas por edición. Revisar tamaño y duración de creación antes de aplicarla a una base grande.

El registro interno `ATTEMPT_COUNTER` en `draw_rules` conserva `config.lastUsed` aunque se eliminen intentos. No es una regla editable por el organizador ni requiere cambiar el schema. Generación considera tanto ese contador como el máximo conservado y actualiza contador e intento bajo el mismo bloqueo y transacción. Las configuraciones anteriores sin contador se inicializan al siguiente sorteo; no se puede reconstruir un número que ya hubiera sido eliminado antes de incorporar este control.

## Tablas opcionales de seguridad

`request_rate_limits` contiene HMAC de dirección/categoría, ventana, intentos y caducidad; no direcciones en claro. `audit_events` contiene eventos e identificadores que sobreviven al borrado de los datos de aplicación, sin contactos, secretos ni texto libre. Ambas habilitan RLS y revocan grants públicos en sus migraciones. La app detecta su ausencia y declara la limitación; no las crea automáticamente.

Las migraciones hasta `0013` están aplicadas en Production. Las operaciones no reescribieron migraciones históricas; las migraciones futuras siguen requiriendo destino explícito, autorización y backup verificado.
