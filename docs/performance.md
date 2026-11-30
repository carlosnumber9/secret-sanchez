# Rendimiento de peticiones

## Alcance

La auditoría inicial midió lecturas en Production, no mutaciones. Los cambios siguientes no tienen todavía una medición comparativa desplegada. No se han cambiado regiones, credenciales ni schema remoto.

## Optimizaciones implementadas

- Autorización común: lecturas con claims verificados y JWKS reutilizable; mutaciones con validación remota. Se conserva la consulta de administrador por petición y se documenta la ventana de revocación del JWT.
- Acceso común a Postgres: dos conexiones por instancia permiten ejecutar lecturas independientes sin serializarlas todas. `DATABASE_POOL_SIZE=1..5` permite ajustar el presupuesto según el pooler de Supabase y las instancias; las consultas de una transacción siguen compartiendo conexión. No se ha cambiado la configuración del proveedor.
- `GET /`: familia e historial se obtienen en una consulta relacional, sin un viaje previo para resolver la familia.
- Lectura de censo compartida por `/familia` y `GET /api/admin/family`: una consulta relacional reemplaza tres viajes; la proyección agrupa participantes en una pasada.
- Relaciones de edición: metadatos de Drizzle para consultas correlacionadas en un solo viaje. No son cambios de schema SQL y no requieren migraciones.
- Configuración de edición, compartida por página y GET de refresco: seis consultas se concentran en una lectura relacional. La exposición del reparto solo se calcula cuando existe uno vigente.
- `GET /ediciones/[id]/sorteo`: una consulta devuelve edición, intento y recuento; no descarga el censo completo ni calcula el recuento cuando ya existe reparto.
- Lectura de entregas, compartida por página y GET: edición e intento vigente se resuelven juntos. Con reparto, una segunda consulta obtiene asignaciones mínimas y último estado de cada canal mediante búsquedas indexadas; no transfiere filas completas del historial.
- Edición de configuración: se evita la lectura inicial de referencia del bloqueo común, manteniendo familia antes de edición y volviendo a leer la edición después de adquirir el bloqueo para no usar un estado obsoleto.
- `PATCH /api/admin/editions/[id]/participants/[participantId]`: acepta cambios parciales y evita UPDATE sin diferencias. Participa, Regala, Recibe y canales actualizan la UI de forma optimista, revierten al fallar y bloquean solo la persona pendiente y los controles de su unidad que dependen de ella. Los miembros se agrupan una vez por render.
- Redirecciones legacy: GET/HEAD de las cinco rutas antiguas se resuelven antes de consultar sesión o BD; el destino sigue protegido y las mutaciones no usan este atajo.
- Recursos comunes de administración y login: fondo estático, sin descargar ni ejecutar el chunk 3D, modelo o textura. La revelación pública conserva el fondo diferido y sus políticas de accesibilidad.
- `PATCH /api/admin/families/[id]/name`: la UI usa el endpoint incremental en lugar de transmitir el censo completo. El servidor lee una instantánea relacional para validar la revisión bajo el bloqueo de familia; mantiene el hash y la detección de conflictos existentes.
- `PATCH /api/admin/families/[id]/layout`: instantánea en un viaje, ediciones consultadas solo para altas o cambios de bebé y búsquedas con Map/Set. Conserva la revisión y serialización de la familia y la actualización masiva de diferencias.
- `PATCH /api/admin/participants/[id]`: contactos incrementales desde la cola del censo, con familia y revisión verificadas en servidor. Los cambios de bebé sincronizan todas las ediciones editables en un UPDATE, sin bucles ni lectura global de repartos.
- `POST /api/admin/islands`: crea las configuraciones de ediciones mediante INSERT SELECT, sin descargar IDs ni construir el producto en JavaScript.
- `POST /api/admin/participants`: calcula la posición dentro del INSERT y propaga configuraciones mediante INSERT SELECT, ahorrando dos viajes con ediciones existentes.
- `PATCH /api/admin/islands/[id]`: evita repetir la lectura/autorización después de bloquear la familia; UPDATE RETURNING conserva el rechazo de unidades desaparecidas.
- `DELETE /api/admin/participants/[id]`: recalcula los estados de todas las ediciones afectadas en un UPDATE correlacionado, en lugar de dos viajes por edición. El helper también sirve a bajas desde layout/unidades.
- `DELETE /api/admin/islands/[id]`: mover integrantes conserva el orden con una actualización masiva y calcula la posición de destino dentro del mismo SQL, sin un UPDATE por persona.
- `GET /api/admin/participants/[id]/deletion-impact`: entidad autorizada y conteos en una consulta; las asignaciones afectadas se materializan una vez para reutilizarlas en los agregados.
- `GET /api/admin/islands/[id]/deletion-impact`: cuenta y selecciona integrantes dentro del agregado SQL, sin descargar sus IDs; autorización y resultado salen en un solo viaje.
- `POST /api/admin/editions`: configura unidades y personas mediante dos INSERT SELECT, sin transferir el censo al servidor. La selección de canal respeta contactos disponibles y el mismo patrón telefónico.
- `PUT /api/admin/editions/[id]/rules`: compara reglas/exclusiones bajo bloqueo y escribe solo las colecciones modificadas; no descarga miembros cuando no se solicitan exclusiones. Conserva contadores internos.
- `PATCH /api/admin/editions/[id]/islands/[islandId]`: une configuración y validación de representante, evita UPDATE sin cambios y responde visualmente de forma optimista con reversión si falla.
- `POST /api/admin/editions/[id]/draws/generate`: reglas, exclusiones y número de intento se leen en un viaje; representantes se resuelven mediante Map. La generación, snapshots y tokens siguen en una transacción protegida.
- `POST /api/admin/editions/[id]/draws/[drawId]/revoke`: sincroniza cambios de bebé en un UPDATE con JOIN, sin descargar participantes ni escribir fila por fila.
- `POST /api/admin/editions/[id]/notifications/send`: pagina trabajos en SQL y solo transfiere los cuatro contactos/tokens necesarios. Calcula cobertura mediante EXISTS sobre últimos estados, sin descargar todo el historial en cada continuación. Conserva cursores, selección, idempotencia, límites y resultados inciertos.
- Proveedor Gmail del lote: comparte una conexión SMTP durante un máximo de cuatro mensajes y la cierra al terminar, incluso ante errores. `maxRequeues=0` impide reintentos automáticos de resultados inciertos; no aumenta el ritmo de envío.
- `DELETE /api/admin/editions/[id]`: el bloqueo compartido con generación/revocación resuelve y bloquea la familia en un viaje, en lugar de consultar primero su ID. Conserva orden de bloqueo, relectura de edición y cascadas atómicas.
- `PATCH /api/admin/editions/[id]`: reutiliza la fila recién bloqueada y no escribe ni modifica updatedAt cuando nombre/año no cambian.
- `GET /api/admin/editions`: proyecta solo identificación y campos visibles del historial; no devuelve configuración de familia, fechas internas ni identidad del creador repetidas en cada fila.
- `POST /api/admin/notifications/manual`: elimina el JOIN de familia redundante y selecciona solo ciphertext, estado e IDs de auditoría, sin cargar contactos, nombres, receptor ni hash del token. Mantiene autorización y auditoría antes de devolver el enlace.
- `POST /api/auth/logout`: el enriquecimiento opcional de identidad usa claims verificados en vez de forzar una consulta remota. El cierre de sesión continúa siendo remoto, local al dispositivo y no depende del enriquecimiento; conserva el límite de 750 ms para fallback/renovación.
- Exposición del reparto en configuración: notificaciones, aperturas y copias auditadas se agregan en una consulta; la capacidad opcional sigue cacheada y la ausencia de auditoría se representa con `manual: null`.
- Limitador compartido de mutaciones: limpieza periódica e incremento atómico se ejecutan en un viaje. La limpieza excluye la clave que se está incrementando y mantiene su límite de 200 filas; no se relaja el presupuesto.
- `POST /api/webhooks/kapso`: la actualización condicional y la identificación de eventos ignorados comparten una sentencia SQL; duplicados y eventos atrasados no requieren una segunda consulta ni degradan estados.
- `POST /api/webhooks/resend`: reutiliza la transición atómica en un viaje, conservando verificación de canal y la supresión permanente de rebotes/quejas.

## Validación de seguridad

Las pruebas verifican JWT ES256 con claves generadas localmente, reutilización de JWKS entre clientes y rechazo de firmas alteradas o tokens caducados. El fallback simétrico y el logout se prueban con respuestas HTTP sintéticas, nunca contra Supabase real.

La integración usa PostgreSQL temporal en loopback. Comprueba un viaje de negocio para historial, censo, configuración sin reparto, resumen de sorteo y cada impacto destructivo; dos para entregas o configuración con reparto y auditoría ya detectada. También contrasta las inserciones SQL con las combinaciones de la política de contacto, los movimientos ordenados y los permisos. Estos conteos excluyen autenticación y no son mediciones de latencia en Production.

El smoke SSR ejecuta el handler compilado con valores sintéticos: comprueba privacidad/CSP, autorización, fondo estático de administración/login y redirecciones legacy sin consulta de sesión.
