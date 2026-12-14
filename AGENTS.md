# AGENTS.md

## Proyecto

Secret Sanchez es una app familiar de Amigo Invisible para Reyes. El objetivo actual es que Juan pueda organizar el sorteo, gestionar participantes, generar asignaciones y enviar o consultar enlaces secretos de revelacion.

## Estado Actual Del MVP

- La app usa Astro con SSR y adapter de Vercel.
- Hay React Islands para las partes interactivas de administracion.
- Supabase se usa siempre para Auth y Postgres, tambien desde local.
- La configuración histórica compartía datos. Desarrollo y Preview deben usar proyectos independientes; las guardas rechazan destinos compartidos. No ejecutar migraciones reales sin autorización explícita.
- Drizzle define el schema relacional en `src/db/schema.ts`.
- Gmail SMTP envia email con `GMAIL_USER` y `GMAIL_APP_PASSWORD`, sin dominio propio. Resend solo conserva callbacks historicos.
- Kapso esta integrado para WhatsApp; su activacion requiere credenciales, plantilla aprobada y webhook.

## Documentacion

- `docs/README.md` es el indice y la fuente de verdad documental del proyecto.
- `docs/draw-walkthrough.md` es el recorrido canónico para agentes y organizadores, desde Familia hasta entrega, revelación, reversión y borrado. `/ayuda` ofrece su versión breve dentro de la app; mantener ambas coherentes con las etiquetas y acciones reales.
- Actualizar las docs en el mismo cambio que modifica el comportamiento descrito.
- Distinguir entre comportamiento implementado, parcial, previsto y por decidir.
- Los commits usan `<type>(<scope opcional>): <descripcion en ingles y pasado simple>`.
- Ejemplo: `feat: Added Whatsapp integration over participants`.
- La convencion completa vive en `docs/git-workflow.md`.

## Stack

- Astro
- React
- TypeScript
- shadcn/ui con Base UI
- Tailwind CSS 4
- CSS por componente y estilos globales en `src/styles`
- Supabase Auth y Postgres
- Drizzle ORM
- Gmail SMTP con Nodemailer
- Vercel

## Comandos

- Instalar dependencias: `npm install`
- Desarrollo: `npm run dev`
- Validar tipos y build: `npm run build`
- Pruebas unitarias: `npm test`
- Preparar admin: `npm run admin:bootstrap -- --email ... --name ...`
- Asignar contraseña: `npm run admin:set-password -- --user-id ...`
- Preview local: `npm run preview`
- Generar migraciones Drizzle: `npm run db:generate`
- Ejecutar migraciones Drizzle: `npm run db:migrate`
- Sincronizar schema directamente: `npm run db:push`
- Abrir Drizzle Studio: `npm run db:studio`

Antes de cerrar cambios de codigo, ejecutar `npm run build` cuando sea razonable para el alcance del cambio.

## Variables De Entorno

Variables publicas:

- `PUBLIC_SUPABASE_URL`
- `PUBLIC_SUPABASE_ANON_KEY`

Variables solo servidor:

- `DATABASE_URL`
- `REVEAL_TOKEN_ENCRYPTION_KEY`
- `GMAIL_USER`
- `GMAIL_APP_PASSWORD`
- `RESEND_WEBHOOK_SECRET`
- `KAPSO_API_KEY`
- `KAPSO_PHONE_NUMBER_ID`
- `KAPSO_TEMPLATE_NAME`
- `KAPSO_TEMPLATE_LANGUAGE`
- `KAPSO_WEBHOOK_SECRET`
- `KAPSO_TEST_RECIPIENT_PHONE`

Variable de app:

- `APP_URL`, obligatorio y apuntando al origen canónico del entorno actual.
- `APP_ENV`, contexto explícito local; `VERCEL_ENV` prevalece en Vercel.
- `PRODUCTION_SUPABASE_URL` y `PRODUCTION_APP_URL`, referencias públicas obligatorias fuera de Production.
- `NOTIFICATION_TEST_EMAIL`, destinatario seguro para envíos no productivos.

No exponer variables privadas en codigo cliente, paginas publicas, logs o payloads JSON.

## Estructura Del Codigo

- `src/pages`: paginas Astro y rutas dinamicas.
- `src/pages/api`: API routes.
- `src/pages/api/auth/login.ts`: endpoint que valida email y contraseña y escribe cookies de Supabase.
- `src/pages/r.astro`: revelacion publica; el token vive en el fragmento.
- `src/layouts`: layouts base, admin y revelacion publica.
- `src/components`: componentes Astro reutilizables.
- `src/components/react`: islas React interactivas.
- `src/components/react/EditionPhaseTabs`: cabecera compartida de las fases Participantes y Estado del reparto; `EditionWorkspace` coordina configuración, generación y reversión. `EditionWorkspace.css` comparte el detalle móvil con la página de entregas.
- `src/components/react/RevealGift`: presentación pública y de simulación, con la escena 3D existente como regalo interactivo y alternativa pulsable cuando WebGL no está disponible. Mantener el receptor oculto hasta la confirmación de API y la apertura de escena; el aviso de simulación queda después de la primera pantalla.
- `src/actions`: casos de uso autorizados; `drawLifecycle.ts` coordina generación y revocación.
- `src/db/schema.ts`: schema Drizzle.
- `src/db/queries`: acceso persistente a datos.
- `src/lib`: utilidades de entorno, Supabase, tokens, hashing, logging, Gmail y Kapso.
- `src/services/draw`: reglas, validacion y generacion del sorteo.
- `src/services/notifications`: envio de notificaciones.
- `drizzle`: migraciones y snapshots generados por Drizzle.

## Rutas Existentes

- `/`: entrada inicial.
- `/login`: acceso de administrador por email y contraseña.
- `/inicio`, `/sorteo`, `/envios` y `/ediciones`: redirecciones al historial en `/`.
- `/familia`: gestion de nucleos y participantes.
- `/ayuda`: instrucciones protegidas para administradores, con pasos y preguntas frecuentes.
- `/ediciones/[id]`: fase Participantes, roles, generación, reversión e intentos; el editor de reglas y exclusiones está oculto, pero se conservan las guardadas y su API.
- `/ediciones/[id]/sorteo`: compatibilidad de solo lectura; redirige a Participantes sin intento vigente o a Estado del reparto si existe.
- `/ediciones/[id]/envios`: fase Estado del reparto, encargos y mensajes; su pestaña está deshabilitada sin intento vigente.
- `/r#token`: revelacion publica sin login.
- `/simulacion/adulto` y `/simulacion/bebe`: simulaciones protegidas para administradores, seleccionadas al azar desde el censo y sin modificar ni consultar repartos reales.
- `/api/auth/login`: API para iniciar sesion por contraseña.
- `/api/admin/editions/[id]/draws/generate`: generación protegida por edición.
- `DELETE /api/admin/editions/[id]`: borrado permanente de cualquier edición, con confirmación explícita y cascadas existentes; conserva censo, otras ediciones y auditoría e invalida sus enlaces.
- `/api/auth/logout`: cierre de sesión local.
- `/api/admin/*`: mutaciones administrativas protegidas.
- `/api/reveal/resolve` y `/api/reveal/open`: resolucion y apertura publica.
- `/api/health`: comprobacion de configuracion y base.

## Auth Y Proteccion

- El login usa email y contraseña de Supabase.
- La autorización busca primero `admin_users.auth_user_id` y solo usa email para enlazar filas legacy sin UUID.
- `src/middleware.ts` protege `/`, `/ediciones/*`, `/simulacion/*`, `/inicio`, `/familia`, `/ayuda`, `/sorteo`, `/envios` y APIs bajo `/api/admin`.
- Las paginas protegidas redirigen a `/login?next=...` cuando no hay admin.
- Las APIs protegidas responden `401` cuando no hay sesión y `403` cuando la cuenta no está autorizada como admin.
- La sesion de Supabase se crea en servidor mediante `src/pages/api/auth/login.ts`.

## Datos Compartidos

- Todos los administradores autorizados comparten una única familia y todas sus ediciones.
- `families.owner_admin_id` conserva el creador histórico; no debe usarse como filtro de autorización.
- Mantener la comprobación de pertenencia a `admin_users` en servidor y la identidad real del actor en auditoría.
- La creación inicial se serializa y rechaza familias adicionales; consolidar datos históricos solo mediante operación explícita con recuperación verificada.

## Modelo De Datos

El schema actual incluye:

- `admin_users`
- `families`
- `family_islands`
- `participants`
- `draw_editions`
- `edition_participants`
- `edition_island_configs`
- `draw_rules`
- `exclusion_rules`
- `draws`
- `draw_participants`
- `assignments`
- `notification_logs`
- `request_rate_limits` y `audit_events` (opcionales hasta aplicar sus migraciones)

Estados y enums principales:

- Ediciones: `ready`, `drawn`, `sent`, `archived`; `draft` solo legacy antes de `0007`
- Sorteos: `draft`, `generated`, `locked`, `sent`, `revoked`
- Canal preferido: `email`, `whatsapp`, `both`, `manual`
- Canal de notificacion: `email`, `whatsapp`, `manual`
- Estado de notificacion: `pending`, `sent`, `delivered`, `failed`, `opened`, `read`, `manual`

## Sorteo

- La regla implementada actualmente evita autoasignacion.
- La regla `NO_SAME_ISLAND` evita asignaciones dentro del mismo nucleo familiar cuando `noSameIsland` esta activo.
- Hay soporte para exclusiones manuales mediante pares `fromParticipantId` y `toParticipantId`.
- La generación usa emparejamiento bipartito acotado y barajado con `crypto.randomInt`.
- La validacion vive en `src/services/draw/validateDraw.ts`.
- La generacion persistida vive en `src/actions/drawLifecycle.ts`, usa transaccion y rechaza otro sorteo activo.
- Cada edicion configura roles adultos y `canGiveToBabies` de forma independiente. Cada adulto seleccionado aporta un regalo infantil; cada bebe recibe dos de nucleos distintos, nunca del suyo.
- Generar guarda ambos repartos o ninguno y no envia mensajes. El envio exige una accion posterior confirmada.
- Los roles y canales se guardan automáticamente por unidad, con bloqueo y velo locales. Esperar al guardado antes de «Realizar reparto». Los avisos de totales no garantizan viabilidad: el servidor valida contactos y capacidad global de núcleos al generar.
- Cada encargo tiene enlace propio: un adulto puede tener «Regalo» y «Regalo para bebé». Los snapshots conservan contactos y canales de la generación; cambiar Familia no corrige un intento vigente.
- Al mostrar el receptor infantil, panel y apertura usan «Nombre - Regalo 1» o «Nombre - Regalo 2». El número se deriva del orden ascendente de UUID de todas las asignaciones `baby` del mismo intento y receptor, antes de filtrar por token; no se guarda ni cambia nombres, parejas o enlaces existentes. La preparación pública no devuelve receptor ni número; los encargos adultos no llevan sufijo.
- No existen representantes ni regaladores colectivos. La pertenencia familiar se usa como restriccion de ambos repartos.
- La tabla administrativa precarga receptores y permite mostrarlos con un ojo local; la ocultacion es visual, sin API ni auditoria adicional.
- Los tokens se guardan como hash y ciphertext AES-256-GCM.
- «Revertir reparto» abre un modal «Cancelar» / «Revertir», sin frase escrita ni motivo. La UI envía la confirmación interna exigida por API. Invalida enlaces y conserva el intento; no retira mensajes ni información ya vista. El borrado permanente desde la papelera de la fila del historial es una operación distinta y compartida entre todos los administradores.

## Notificaciones

- El panel exige confirmacion antes de enviar emails reales.
- Los botones son «Enviar pendientes», «Reintentar fallidos» y «Reenviar seleccionados». Email pendiente se muestra como «Pendiente de enviar»; WhatsApp como «Pendiente».
- «Actualizar estados» solo lee la base de datos y el intento vigente: no envía, reintenta ni consulta proveedores. La apertura pública no requiere login y se registra separadamente del envío.
- Los intentos se guardan con clave de idempotencia local. SMTP no deduplica en proveedor; no reintentar automaticamente resultados inciertos.
- La copia de respaldo descifra el enlace bajo autorizacion y se audita en Vercel.
- WhatsApp usa Kapso y actualiza estados mediante webhook firmado.
- La copia de enlaces es un respaldo auditado en Vercel, no un canal de entrega.

## Estilo Y Convenciones Existentes

- TypeScript con imports usando alias `@/`.
- Astro para paginas, layouts y componentes estaticos.
- React solo para interaccion cliente.
- Tailwind CSS 4 y shadcn/ui para componentes base.
- CSS normal por componente para layout y contenedores translúcidos.
- Componentes Astro y React suelen tener su `.css` junto al componente.
- En las dos fases de edición, hasta 720 px las tablas van de borde a borde y las superficies se aplanan. Cabeceras y nombres permanecen fijos en sus ejes, con scroll local sin ensanchar la página; al llegar al límite vertical continúa el scroll de página.
- El contenedor local de entregas posiciona y recorta los textos absolutos `sr-only` para no extender el documento tras el footer. No sustituirlo por un parche global de overscroll; el footer permanece al final del flujo natural.
- Validacion de inputs de API con Zod.
- Preferir cambios pequenos y coherentes con los patrones existentes.
- No introducir nuevas librerias si el patron actual o la plataforma ya resuelven el problema.
- Mantener textos de UI en espanol.

## Reglas Para Agentes

- Leer el codigo cercano antes de editar.
- La configuracion de Supabase y base es obligatoria.
- No usar el Supabase productivo desde local/Preview; revisar siempre el destino antes de una escritura operativa.
- No escribir secretos ni valores reales de `.env` en documentacion, tests, logs o commits.
- No revertir cambios del usuario.
- Si se modifica schema, actualizar o generar migraciones de forma explicita y explicar el impacto.
- Si se toca auth, credenciales, cookies o middleware, revisar tambien las rutas relacionadas antes de cerrar.

## Agent Team

- Keep all agent names and agent specifications in English.
- The main chat remains the orchestrator and owns architecture, scope, risk, acceptance criteria, validation requirements, semantic review, and the logical commit plan.
- Use the custom agents documented in [docs/agent-workflow.md](docs/agent-workflow.md) for substantial, separable work. Keep delegation to one level; workers do not spawn workers.
- Pass each worker a clear objective, assigned files or scope, constraints, acceptance criteria, and required checks. Prefer minimal fresh context and set the specified model and reasoning effort explicitly when supported.
- Agent restrictions are behavioral instructions within the current session permissions, not separate filesystem or execution sandboxes.
- Never ask workers to read or print `.env` values, access production data, run real migrations, or send real notifications without explicit scope authorization.

## Decisiones Pendientes

Estas decisiones no estan fijadas en el repo. No asumirlas sin confirmacion o sin que el codigo existente lo deje claro:

- Politica exacta de tests automatizados.
- Herramienta end-to-end y regresión visual; unitarias e integración usan Node test y tsx.
- Politica de lint/format mas alla de `astro check` dentro de `npm run build`.
- Criterios finales de UI/design system.
- Roles diferenciados entre administradores, si se requieren en el futuro. Todos los administradores autorizados comparten actualmente una única familia y sus ediciones.
