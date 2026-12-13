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
- `GET /ediciones/[id]/sorteo`: la ruta de compatibilidad consulta edición e intento y redirige a Participantes o Estado del reparto. Conserva la consulta acotada histórica con recuento; no descarga el censo completo ni calcula el recuento cuando ya existe reparto.
- Lectura de entregas, compartida por página y GET: edición e intento vigente se resuelven juntos. Con reparto, una segunda consulta obtiene asignaciones mínimas y último estado de cada canal mediante búsquedas indexadas; no transfiere filas completas del historial.
- Edición de configuración: se evita la lectura inicial de referencia del bloqueo común, manteniendo familia antes de edición y volviendo a leer la edición después de adquirir el bloqueo para no usar un estado obsoleto.
- `PATCH /api/admin/editions/[id]/participants/[participantId]`: acepta cambios parciales y evita UPDATE sin diferencias. Participa, roles adultos e infantiles y canales actualizan la UI de forma optimista, revierten al fallar y bloquean todos los controles de la unidad pendiente con velo local, no toda la página. Los miembros se agrupan una vez por render. La generación espera a que terminen los guardados.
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
- `PATCH /api/admin/editions/[id]/islands/[islandId]`: activa o desactiva la unidad, evita UPDATE sin cambios y responde visualmente de forma optimista con reversión si falla.
- `POST /api/admin/editions/[id]/draws/generate`: reglas, exclusiones y número de intento se leen en un viaje. Los roles adultos e infantiles se resuelven independientemente. La generación, snapshots y tokens siguen en una transacción protegida.
- `POST /api/admin/editions/[id]/draws/[drawId]/revoke`: sincroniza cambios de bebé en un UPDATE con JOIN, sin descargar participantes ni escribir fila por fila.
- `POST /api/admin/editions/[id]/notifications/send`: pagina trabajos en SQL y solo transfiere los cuatro contactos/tokens necesarios. Calcula cobertura mediante EXISTS sobre últimos estados, sin descargar todo el historial en cada continuación. Conserva cursores, selección, idempotencia, límites y resultados inciertos.
- Proveedor Gmail del lote: comparte una conexión SMTP durante un máximo de cuatro mensajes y la cierra al terminar, incluso ante errores. `maxRequeues=0` impide reintentos automáticos de resultados inciertos; no aumenta el ritmo de envío.
- `DELETE /api/admin/editions/[id]`: el bloqueo compartido con generación/revocación resuelve y bloquea la familia en un viaje, en lugar de consultar primero su ID. Conserva orden de bloqueo, relectura de edición y cascadas atómicas.
- `PATCH /api/admin/editions/[id]`: reutiliza la fila recién bloqueada y no escribe ni modifica updatedAt cuando el nombre no cambia.
- `GET /api/admin/editions`: proyecta solo identificación y campos visibles del historial; no devuelve configuración de familia, fechas internas ni identidad del creador repetidas en cada fila.
- `POST /api/admin/notifications/manual`: elimina el JOIN de familia redundante y selecciona solo ciphertext, estado e IDs de auditoría, sin cargar contactos, nombres, receptor ni hash del token. Mantiene autorización y auditoría antes de devolver el enlace.
- `POST /api/auth/logout`: el enriquecimiento opcional de identidad usa claims verificados en vez de forzar una consulta remota. El cierre de sesión continúa siendo remoto, local al dispositivo y no depende del enriquecimiento; conserva el límite de 750 ms para fallback/renovación.
- Exposición del reparto en configuración: notificaciones, aperturas y copias auditadas se agregan en una consulta; la capacidad opcional sigue cacheada y la ausencia de auditoría se representa con `manual: null`.
- Limitador compartido de mutaciones: limpieza periódica e incremento atómico se ejecutan en un viaje. La limpieza excluye la clave que se está incrementando y mantiene su límite de 200 filas; no se relaja el presupuesto.
- `POST /api/webhooks/kapso`: la actualización condicional y la identificación de eventos ignorados comparten una sentencia SQL; duplicados y eventos atrasados no requieren una segunda consulta ni degradan estados.
- `POST /api/webhooks/resend`: reutiliza la transición atómica en un viaje, conservando verificación de canal y la supresión permanente de rebotes/quejas.

La navegación de fases y «Actualizar estados» no envían notificaciones. El refresco solo lee el intento vigente
y los estados persistidos; no añade consultas a proveedores. El ojo de la tabla cambia visibilidad local de datos
ya precargados, sin nueva petición. Las tablas de las dos fases desplazan localmente ambos ejes; el contenedor de
entregas contiene sus textos absolutos `sr-only` para no prolongar la página después del footer, sin parche global
de overscroll. Estos ajustes de interfaz no constituyen una medición nueva de rendimiento.

La navegación usa un fundido nativo de opacidad de 200 ms solo en el contenido principal, con intercambio sin
animación cuando falta la API. Se ha retirado la reconstrucción visual del DOM, el controlador GSAP de navegación
y sus temporizadores; GSAP sigue siendo necesario para la escena del regalo y su bundle SSR. No se han medido
mejoras de latencia, memoria o fluidez atribuibles a este cambio. La revelación queda fuera de las capturas y omite
la transición completa al entrar o salir.

## Validación de seguridad

Las pruebas verifican JWT ES256 con claves generadas localmente, reutilización de JWKS entre clientes y rechazo de firmas alteradas o tokens caducados. El fallback simétrico y el logout se prueban con respuestas HTTP sintéticas, nunca contra Supabase real.

La integración usa PostgreSQL temporal en loopback. Comprueba un viaje de negocio para historial, censo, configuración sin reparto, resumen de sorteo y cada impacto destructivo; dos para entregas o configuración con reparto y auditoría ya detectada. También contrasta las inserciones SQL con las combinaciones de la política de contacto, los movimientos ordenados y los permisos. Estos conteos excluyen autenticación y no son mediciones de latencia en Production.

El smoke SSR ejecuta el handler compilado con valores sintéticos: comprueba privacidad/CSP, autorización, fondo estático de administración/login y redirecciones legacy sin consulta de sesión.

Resultado verificado antes de publicar, con Node 22.23.4: 111 pruebas unitarias, 43 de integración, smoke SSR y `npm run build` correctos. El build mantiene avisos sobre Shiki/CSP y el chunk 3D de la revelación pública; no hay errores de tipos. No se han ejecutado mutaciones de Production ni envíos a proveedores reales.

## Línea base medida antes de los cambios

Auditoría del 29 de noviembre de 2026 en Production: 26 personas, cinco unidades y cuatro ediciones `ready`. Siete muestras secuenciales por ruta, desde el inicio de fetch hasta consumir el cuerpo, evitando caché del navegador. Los tiempos incluyen red y servidor, no aíslan SQL ni miden hidratación/LCP. Las redirecciones excluyen la carga del destino y entregas corresponde al caso sin reparto.

| GET | Mediana, ms | Mínimo–máximo, ms |
| --- | ---: | ---: |
| `/` | 1058 | 831–1169 |
| `/familia` | 1333 | 1140–1452 |
| `/ediciones/[id]` | 1775 | 1577–1842 |
| `/ediciones/[id]/sorteo` | 1304 | 1197–1504 |
| `/ediciones/[id]/envios` | 850 | 807–1026 |
| `/ayuda` | 518 | 434–650 |
| `/login` | 143 | 138–145 |
| `/r`, sin token | 143 | 136–163 |
| `/api/admin/family` | 1211 | 1184–1242 |
| `/api/admin/editions` | 819 | 639–911 |
| `/api/admin/editions/[id]` | 1758 | 1570–1888 |
| `/api/admin/editions/[id]/deliveries` | 1003 | 902–1163 |
| `/api/admin/participants/[id]/deletion-impact` | 986 | 811–1126 |
| `/api/admin/islands/[id]/deletion-impact` | 1188 | 999–1233 |
| `/api/health` | 231 | 225–337 |
| `/inicio` | 512 | 435–716 |
| `/sorteo` | 514 | 506–687 |
| `/envios` | 511 | 431–635 |
| `/ediciones` | 512 | 435–693 |
| `/ediciones/nueva` | 456 | 430–719 |

## Comparación estructural

Consultas de negocio por carga, sin contar autorización, limitador ni detección inicial de tablas opcionales:

| Carga | Antes | Después |
| --- | ---: | ---: |
| Historial | 2 | 1 |
| Censo | 3 | 1 |
| Configuración sin reparto | 6 | 1 |
| Resumen de sorteo | 4 | 1 |
| Entregas sin reparto | 2 | 1 |
| Entregas con reparto | 4 | 2 |
| Impacto de persona | 2 | 1 |
| Impacto de unidad | 3 | 1 |
| Cambio de opción de participante | 6 | 4; 3 si no cambia nada |

## Rutas sin reescritura específica y límites

- Ayuda se beneficia de claims y fondo estático; login evita el 3D y comparte el limitador optimizado, pero verificar la contraseña contra Supabase sigue siendo obligatorio.
- `GET /api/health` ya ejecuta una única consulta mínima. No se reemplaza por una respuesta cacheada que oculte fallos de base.
- `POST /api/reveal/resolve` ya proyecta únicamente la preparación con búsqueda por hash indexado. `POST /api/reveal/open` ya combina bloqueo y apertura atómica. Ambos se benefician del limitador común; no se cachean secretos ni se adelanta la apertura.
- `POST /api/admin/groups` conserva la serialización de la creación inicial. Los dos POST legacy que responden 410 conservan autorización y limitador; no se cambian sus contratos por ahorrar comprobaciones.
- No se ha rotado la clave de Supabase. Si el proyecto usa HS256, `getClaims` mantiene la validación remota por diseño; para eliminarla se necesita evaluar una migración operativa a claves asimétricas.
- La región de Supabase, el presupuesto remoto de conexiones y los índices realmente aplicados requieren comprobación operativa; no se infieren del schema local ni se han modificado.
- Colas persistentes de notificación, paginación de un historial grande y más separación de bundles son trabajos adicionales, no implementados por esta optimización. No se ha medido CPU/INP ni una mejora de latencia después del despliegue; los tiempos iniciales no son una promesa de rendimiento futuro.
