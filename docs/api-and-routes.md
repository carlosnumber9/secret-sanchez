# API y rutas

## Páginas

| Ruta | Acceso | Comportamiento |
| --- | --- | --- |
| `/` | Administrador | Historial, alta y borrado permanente de ediciones; es la página principal. |
| `/familia` | Administrador | Censo permanente, movimientos y borrado destructivo. |
| `/ayuda` | Administrador | Instrucciones numeradas del recorrido completo, reglas y preguntas frecuentes de seguridad operativa. |
| `/ediciones/[id]` | Administrador | Fase Participantes: configuración, generación, intentos y revocación. |
| `/ediciones/[id]/sorteo` | Administrador | Compatibilidad: redirige a Participantes sin intento vigente o a Estado del reparto si existe; solo lectura. |
| `/ediciones/[id]/envios` | Administrador | Fase Estado del reparto: encargos y entregas del intento vigente; pestaña deshabilitada sin él. |
| `/r#token` | Público con token | Revelación de un token vigente. |
| `/simulacion/adulto`, `/simulacion/bebe` | Administrador | Previsualización local con participantes del censo; no usa el sorteo real. |

`/inicio`, `/ediciones`, `/sorteo` y `/envios` redirigen a `/`. Los dos últimos evitan elegir implícitamente un sorteo.

## APIs administrativas

- Lectura del censo: `GET /api/admin/family`, con familia, revisión, unidades y participantes editables.
- Familia: `POST /api/admin/groups`, `POST /api/admin/islands`, `PATCH|DELETE /api/admin/islands/[id]`, `POST /api/admin/participants`, `PATCH|DELETE /api/admin/participants/[id]`, `PATCH /api/admin/families/[id]/layout` y `PATCH /api/admin/families/[id]/name`.
- Impacto destructivo: `GET /api/admin/participants/[id]/deletion-impact` y `GET /api/admin/islands/[id]/deletion-impact`.
- Ediciones: `GET|POST /api/admin/editions`, `GET|PATCH|DELETE /api/admin/editions/[id]`. La lectura devuelve el modelo de configuración, intento vigente, exposición e historial de anulaciones, sin contactos ni secretos de revelación.
  POST recibe `{ familyId, name }`; PATCH permite cambiar solo `{ name }`. Ambos contratos rechazan campos desconocidos como `kind` o `year`, para que clientes antiguos no interpreten de forma ambigua el comportamiento nuevo. El GET de colección devuelve `{ edition: { id, name, status }, family: { id, name } }` por fila; la lectura individual conserva el modelo completo de configuración.
- Reglas: `PUT /api/admin/editions/[id]/rules`, con `noSameIsland` y hasta 500 pares dirigidos `exclusions`.
- Configuración: `PATCH /api/admin/editions/[id]/islands/[islandId]` y `PATCH /api/admin/editions/[id]/participants/[participantId]`.
  El PATCH de participante acepta uno o varios de `enabled`, `canGive`, `canReceive`, `canGiveToBabies` y `preferredChannel`; rechaza objetos vacíos o campos adicionales y valida la configuración efectiva bajo bloqueo. La interfaz envía solo la diferencia y revierte el cambio visual si el servidor lo rechaza.
- Intentos: `POST /api/admin/editions/[id]/draws/generate` y `POST /api/admin/editions/[id]/draws/[drawId]/revoke`.
  Generar exige `{ confirmed: true }`, guarda las dos capas juntas y no envía notificaciones. Revertir conserva el contrato `{ confirmation: "ANULAR REPARTO", reason?: string }`; la UI proporciona la confirmación internamente desde un modal Cancelar/Revertir, sin pedir frase escrita ni motivo.
- Estados de entrega: `GET /api/admin/editions/[id]/deliveries`, con `deliveries` y `drawId` (o `null` si no hay reparto vigente).
- Entrega: `POST /api/admin/editions/[id]/notifications/send` y `POST /api/admin/notifications/manual`.

Todas requieren sesión y pertenecer a `admin_users`; todos los administradores comparten familia y ediciones. Las respuestas mantienen `{ ok, data?, message?, code?, errorId? }`.

`DELETE /api/admin/editions/[id]` exige un UUID válido y el cuerpo `{ confirmation: true }`, sin campos adicionales.
Permite borrar cualquier tipo y estado, también definitivas enviadas o archivadas, y devuelve
`{ ok: true, data: { deletedEditionId } }`. La eliminación y sus cascadas se ejecutan en una transacción con bloqueo
de familia y edición, compartido con la generación y revocación. Conserva el censo y la auditoría existente.
Una edición inexistente o inaccesible devuelve `404 EDITION_NOT_FOUND`; una confirmación ausente o inválida devuelve
`400`. El middleware mantiene sesión, autorización, origen, límites y respuestas privadas sin caché.
Los envíos comprueban la existencia del reparto antes de contactar al proveedor; los mensajes ya enviados o en curso
no pueden retirarse. El borrado no permite que una finalización posterior recree la edición.

`PATCH /api/admin/families/[id]/layout` recibe el borrador completo de unidades y personas, incluidas altas, campos editados, unidad, posición, condición de bebé e identificadores de borrados ya confirmados. Valida que el censo no haya cambiado y aplica la familia completa en una sola transacción. La interfaz usa este contrato para cambios estructurales y serializa todas las operaciones con la revisión de la respuesta anterior; nombres y contactos existentes usan los contratos incrementales descritos abajo. Los campos de contacto en edición permanecen fuera del censo enviado hasta su confirmación por pérdida de foco o por su botón de preferencia. El orden de las unidades no forma parte del contrato.

`PATCH /api/admin/families/[id]/name` recibe `{ revision, kind: "island" | "participant", id, name }`. Guarda únicamente el nombre de una entidad existente de esa familia y devuelve `{ name, revision }`. Comprueba autorización y revisión bajo el mismo bloqueo de familia que el guardado completo; rechaza censos obsoletos con `409 FAMILY_DRAFT_STALE`. La interfaz utiliza este guardado incremental dentro de la misma cola serializada que `/layout`.

## APIs públicas

`POST /api/reveal/resolve` y `POST /api/reveal/open` responden como token inválido cuando el intento fue revocado o eliminado, sin revelar la causa.

`POST /api/webhooks/kapso` recibe estados de WhatsApp. No usa sesión administrativa: exige la firma HMAC de Kapso y nunca devuelve datos del reparto.

El envío administrativo admite alcance `all` o `selected` y modos `pending`, `failed` o `force`. La API de respaldo recibe solo `assignmentId`; la copia queda auditada en Runtime Logs y en la tabla opcional de auditoría, no como entrega.

El borrador familiar incluye una `revision` opaca obtenida con el censo. Se compara bajo bloqueo antes de escribir y se devuelve una revisión nueva tras guardar. Si nombres, contactos, roles de bebé, unidades o posiciones cambiaron desde la lectura, responde `409 FAMILY_DRAFT_STALE`; el cliente conserva los contactos en edición, muestra el conflicto y restaura la disposición confirmada si falló un movimiento.

El PATCH de participante acepta opcionalmente `familyId` y `revision` juntos. Con ellos valida el censo bajo bloqueo y devuelve la revisión nueva junto al participante. La UI usa este contrato para contactos y preferencias, sin transmitir el resto de la familia; nombres, contactos y layout comparten una cola y no pierden cambios confirmados.

`POST /api/auth/logout` cierra únicamente la sesión del dispositivo mediante Supabase SSR, rechaza un `Origin` ajeno y redirige con `303` a `/login`. La respuesta no se almacena en caché. No requiere una sesión administrativa vigente, para permitir salir también de sesiones caducadas o cuentas sin autorización.

`POST /api/webhooks/resend` valida los headers Svix y firma del cuerpo original; procesa entrega, retraso, fallo, rebote y supresión. No exige sesión. Ambos webhooks responden `503` para IDs todavía desconocidos, permitiendo reintentos del proveedor.

El envío devuelve `drawId`, `nextCursor`, contadores, resultados inciertos y posible `retryAfterSeconds`. Cada continuación debe conservar `idempotencyKey` y `drawId`. Los errores `409 DRAW_CHANGED` requieren actualizar los datos; el panel vuelve a consultar el intento vigente sin recargar el documento. Las mutaciones pueden devolver `403` por origen, `413` por cuerpo o `429` con `Retry-After`. Véanse [límites](./auth-security.md) y [lotes](./notifications.md).

`POST /api/auth/login` inicia sesión por contraseña; `GET /api/health` informa disponibilidad sin divulgar secretos ni mensajes de conexión.

Las lecturas de refresco mantienen la autorización administrativa y las cabeceras privadas sin caché del middleware. El cliente solicita `cache: "no-store"`. Tras crear la familia, anular un reparto o terminar un envío, se consulta el estado del servidor y se actualiza React sin navegación. Si una mutación confirmada termina bien y falla la lectura posterior, «Actualizar datos» reintenta solamente el GET.

«Actualizar estados» usa únicamente el GET de entregas para releer estados, aperturas e intento vigente en la base
de datos: no envía, no reintenta ni consulta proveedores. El recorrido y los controles operativos se detallan en
[Recorrido completo del reparto](./draw-walkthrough.md).
