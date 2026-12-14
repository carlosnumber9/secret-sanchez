# Calidad y pruebas

## Estado actual

- `npm run build` ejecuta `astro check` y el build SSR.
- TypeScript usa la configuración estricta de Astro.
- Existe una suite unitaria con el runner nativo de Node y `tsx`.
- No hay scripts separados de lint o formato.
- CI instala con `npm ci`, ejecuta unitarias, build, comprobación de schema y auditoría de dependencias. No utiliza secretos reales.

`npm test` y `npm run build` son los controles automáticos locales y deben ejecutarse antes de cerrar cambios de código.

## Objetivos

1. Proteger las invariantes del sorteo.
2. Evitar pérdida o exposición de tokens.
3. Verificar autorización por grupo.
4. Comprobar contratos de API.
5. Cubrir el recorrido crítico del organizador y la revelación.
6. Mantener accesibilidad básica y estados de error.

## Estrategia implementada

Unitarias e integración usan el runner nativo de Node y tsx. End-to-end y regresión visual siguen por definir.

### Unitarias

Prioridad máxima para código de dominio:

- `canAssign`.
- `validateDraw`.
- `generateDraw`.
- Hash y construcción de URLs.
- Selección de canales de notificación y normalización de teléfonos internacionales sin inferir país.
- Cola serial de guardado: encadenamiento de revisiones y recuperación tras errores.
- Dos regalos por bebé de adultos distintos y de dos núcleos diferentes, nunca del propio; un regalo infantil por adulto seleccionado y roles adultos independientes.
- Progresión monotónica de estados de WhatsApp.
- Contrato de renombrado individual: validación de entradas, nombres normalizados y propagación de errores de autorización o revisión.
- Contrato de borrado de edición: UUID, confirmación explícita, rechazo de campos adicionales, identidad administrativa y respuesta sin datos internos.
- Transiciones nativas: contrato CSS de fundido de opacidad de 200 ms solo en `main`, raíz y revelación excluidas,
  fallback sin animación, movimiento reducido y omisión completa al entrar/salir de revelación.
- Adaptador del loader: espera sin ocultar contenido, poda solo en una preparación vigente y no cancelada,
  rechazo de resultados abortados, fallidos u obsoletos y conservación del swap síncrono de Astro.
- Navegación con cambios pendientes: confirmación, limpieza de guardas y restauración del historial antes del router.
- Revelación cliente: tokens solo en memoria por entrada, reemplazo de fragmentos, poda de ramas y limpieza de sesión.
- Respuestas diferidas tras cambio de entrada o desmontaje: rechazo de receptores y navegaciones obsoletas, detención de
  lotes y cooldown, exclusión de reentrada hasta finalizar la petición publicada y conservación de idempotencia.

Las pruebas del sorteo deben repetir generaciones y validar invariantes, no afirmar una asignación aleatoria exacta.

### Integración

- Queries contra una base aislada.
- Email y WhatsApp: Production entrega a los contactos congelados en snapshots; todo entorno no productivo redirige cada canal a su destinatario seguro configurado. Cubrir destinos guardados distintos del destino seguro y fallo cerrado cuando falta el correspondiente destinatario.
- SMTP local: aceptación, rechazos temporales/permanentes, cancelación del socket antes de confirmación y ausencia de recuperación automática de resultados inciertos.
- Renombrado individual bajo bloqueo de familia, revisión obsoleta, autorización y compatibilidad con el guardado del borrador.
- Creación atómica de sorteo y asignaciones.
- Restricciones e índices.
- Login por contraseña y cookies de Supabase con dobles controlados.
- Registro de notificaciones y reintentos.
- Lectura y marcado de una revelación.
- Numeración infantil derivada de UUID sobre asignaciones ya persistidas: enlaces individuales complementarios,
  igualdad con el panel, bebés homónimos e intentos/ediciones separados, reaperturas y apertura concurrente,
  privacidad de preparación, revocación y conservación de parejas, tokens, nombres y primera fecha de apertura.
- Creación concurrente de ediciones ordinarias, orden determinista por fecha de creación e ID, y rechazo de campos API obsoletos `kind`/`year`. Borrado en cualquier estado por administradores compartidos; cascadas de todos los intentos, enlaces invalidados, conservación del censo, otras ediciones y auditoría, y concurrencia con generación y una entrega en curso.

### End-to-end previsto

Recorrido mínimo:

1. Login de administrador.
2. Creación o carga del grupo.
3. Alta de núcleos y participantes.
4. Generación.
5. Acceso al panel de envíos.
6. Apertura de un enlace.

También debe cubrir sesión ausente, grupo ajeno, token inválido y sorteo imposible.

## Matriz de riesgo

| Área | Riesgo | Prioridad |
| --- | --- | --- |
| Sorteo | Asignación inválida o duplicada | Crítica |
| Tokens | Pérdida o exposición | Crítica |
| Autorización | Acceso a otro grupo | Crítica |
| Migraciones | Pérdida de datos | Alta |
| Notificaciones | Duplicados o entrega incorrecta | Alta |
| Auth | Credenciales o sesión rechazadas incorrectamente | Alta |
| UI administrativa | Estado inconsistente | Media |
| Estilos | Regresión visual | Media |

## Validación manual complementaria

- Ejecutar `npm test` y `npm run build`.
- Probar viewport móvil y escritorio.
- Navegar solo con teclado en formularios y acciones.
- Comprobar mensajes de carga, error y éxito.
- Confirmar que la consola y las respuestas no muestran secretos.
- Probar sesión válida, inválida y usuario no autorizado.
- Probar `/r` sin fragmento y con un token inexistente.
- Para cambios de algoritmo, ejecutar casos pequeños e imposibles con datos controlados.
- Para el borrado de ediciones, usar datos de prueba: revisar papelera en móvil/escritorio, cancelar con botón/Escape/clic fuera, confirmar, probar error recuperable y eliminar la última tarjeta. Verificar que el censo y otras ediciones siguen intactos y que los enlaces eliminados ya no abren; comprobar también el listado obsoleto cuando otro administrador ya borró la edición.
- Para transiciones, comprobar el fundido nativo de opacidad de 200 ms únicamente en el contenido principal,
  sin animación de cabecera/footer/fondo ni cambios animados de posición o tamaño. Comprobar primera carga sin
  fundido, intercambio inmediato sin API nativa, navegación rápida, red fallida y movimiento reducido, incluido
  un cambio de preferencia durante la animación. Las regresiones automatizadas cubren la exclusión CSS de raíz
  y revelación, `skipTransition()` al entrar/salir de revelación y el adaptador de carga con abortos, fallos y
  preparaciones obsoletas, además de la limpieza de memoria en login/logout/pagehide y restauración bfcache.
  En Familia probar cancelación y aceptación de enlaces, Atrás/Adelante y saltos de
  varias entradas con contactos sucios o guardados pendientes; recarga y logout conservan el aviso nativo. En revelación,
  verificar que ninguna captura animada muestra al receptor al entrar o salir, probar fragmentos diferentes en `/r`,
  vuelta desde otra sección, errores/reintentos y pérdida deliberada del token
  después de recarga o logout. Las pruebas unitarias no sustituyen esta comprobación del navegador real.
- Con respuestas controladas lentas, volver de `/r#token` a una entrada sin token mientras se abre; no debe aparecer el
  receptor anterior. Salir mientras se crea una edición no debe provocar una navegación posterior. Durante envíos,
  cancelar y aceptar la salida con lote publicado y durante cooldown; al volver, esperar la petición anterior y exigir
  actualización sin reanudación automática. Una petición publicada puede haber entregado mensajes aunque falle su
  transporte. Probar también un fragmento en Familia seguido de Atrás con contactos sucios.

## CI implementada

`.github/workflows/ci.yml` instala con `npm ci`, ejecuta unitarias, build, integración en PostgreSQL 17, `db:check` y auditoría. Solo emplea credenciales sintéticas y acciones fijadas por SHA con permisos de lectura. La ejecución local no certifica el estado de una ejecución remota de Actions.

Pendiente: herramienta end-to-end, lint/formateador, umbral de cobertura y regresión visual.

`npm run db:check` compara el schema con los snapshots en una copia temporal de las migraciones, sin conectar a ninguna base ni modificar el repositorio. La auditoría bloquea avisos altos o críticos; los bajos y moderados quedan visibles para revisión. Las acciones de CI se fijan por SHA y tienen permisos de solo lectura.

## Integración aislada

`TEST_DATABASE_URL=postgresql://...@127.0.0.1:5432/secret_sanchez_test npm run test:integration` aplica las migraciones y ejecuta casos reales de transacción, autorización, idempotencia, revocación y revelación. El comando rechaza hosts externos y bases cuyo nombre no termine en `_test`; no carga `.env`. Los proveedores se sustituyen por transportes controlados. CI prepara PostgreSQL 17 efímero y los roles anon/authenticated. Las pruebas crean y limpian únicamente sus familias sintéticas.

`TEST_DATABASE_URL=... npm run benchmark:db` compara planes `EXPLAIN (ANALYZE, BUFFERS)` con 20.000 logs sintéticos en una tabla temporal, antes y después del índice de historial. No representa latencia de producción; permite comprobar el acceso por índice sin leer datos familiares.

## Pruebas operativas locales

Después del build, `npm run test:ssr` comprueba el handler Vercel compilado y los hashes CSP con configuración sintética. `npm run test:recovery` crea y elimina bases efímeras locales con fixtures, sin archivos de copia. Requiere herramientas PostgreSQL compatibles y permisos locales de creación de bases/roles. Véase [procedimiento](./release-recovery.md). Ninguno certifica el entorno remoto.

## Trazabilidad del servidor

`tests/observability.test.ts` verifica contexto concurrente por petición/trabajo, cabeceras y estados, correlación y
deduplicación de diagnósticos, commit/rollback, presupuestos y redacción. `tests/provider-logging.test.ts` usa
fetch simulado para comprobar aceptación, rechazo, rate limit y resultados desconocidos sin datos privados. Las
pruebas de integración cubren la identidad verificada antes del logout y conservan las invariantes de entregas y
webhooks. El procedimiento manual de Preview está en [observabilidad](./observability.md).

## Comprobador de tipos en el build

`npm run build` comprueba primero que `@astrojs/check` y TypeScript puedan cargarse. Si una dependencia transitiva está ausente, detiene el build con código de salida distinto de cero antes de que Astro ofrezca una instalación interactiva. Una compilación solo se considera validada cuando el comprobador realmente se ha ejecutado. El runtime WASM `@emnapi/runtime` se declara explícitamente como dependencia de desarrollo porque el comprobador lo necesita y la instalación con `legacy-peer-deps` puede omitirlo si solo figura como peer transitivo. La guarda tiene pruebas aisladas de carga correcta y fallo de importación.
