# Arquitectura

## Contexto

Secret Sánchez es una aplicación web SSR. El navegador utiliza páginas Astro y carga React solamente en los bloques
interactivos. El servidor aplica autenticación, ejecuta reglas de negocio, accede a Postgres y contacta con los
proveedores externos.

```mermaid
flowchart LR
  participant["Participante"] --> reveal["Revelación pública<br>/r#token"]
  admin["Organizador"] --> astro["Astro SSR + React Islands"]
  reveal --> astro
  astro --> auth["Supabase Auth"]
  astro --> db["Supabase Postgres<br>Drizzle ORM"]
  astro --> email["Gmail SMTP"]
  astro --> whatsapp["Kapso / WhatsApp"]
  astro --> vercel["Runtime Vercel"]
```

## Stack

- **Astro 7:** routing, SSR, layouts, endpoints y composición de páginas.
- **React:** islas interactivas en el navegador.
- **TypeScript:** contratos y tipos de aplicación.
- **UI:** shadcn/ui con preset `base-rhea`, Base UI y Tailwind CSS 4 mediante el plugin de Vite.
- **Drag and drop:** dnd-kit en la isla React de `/familia`, con superficies ordenables anidadas para unidades y participantes.
- **CSS:** tema y utilidades globales con CSS específico para layout y contenedores translúcidos.
- **Three.js:** escena WebGL cliente del fondo 3D ambiental, cargada desde el layout base.
- **GSAP:** disolución tipo humo con desplazamiento corto, opacidad y desenfoque, solapando salida y entrada del contenido principal,
  coordinados con el router cliente de Astro.
- **Supabase Auth:** email, contraseña y sesión.
- **Supabase Postgres:** persistencia relacional.
- **Drizzle ORM:** schema y acceso tipado a la base.
- **Gmail SMTP:** email transaccional mediante Nodemailer, con cuenta remitente y contraseña de aplicación.
- **Kapso:** plantillas de WhatsApp y webhooks firmados de estado.
- **Vercel:** adapter y despliegue serverless objetivo.
- **Zod:** validación de payloads de API.

## Capas

### Presentación

- `src/pages`: páginas Astro y endpoints.
- `src/layouts`: layouts base, administrativo y público.
- `src/components`: componentes Astro.
- `src/components/ThreeGiftBackground`: escena, carga del modelo y ciclo de vida del fondo 3D.
- `src/components/ui`: componentes React generados por shadcn/ui.
- `src/components/react`: estado e interacción cliente.
- `src/styles`: tokens, tipografía, animaciones y utilidades.

Las páginas deben preparar datos y componer vistas. No deben contener reglas complejas de sorteo o integración con
proveedores.

`BaseLayout` instala `ClientRouter` en todas las páginas. `src/lib/page-transitions.ts` envuelve el `loader` esperado
de `astro:before-preparation`: obtiene el HTML SSR sin animar ni ocultar la página actual. Antes del swap síncrono
captura una capa visual estática del `main` saliente y prepara el entrante; después monta la capa encima del nuevo
contenido y debajo de la cabecera. `astro:page-load` inicia ambos tweens a la vez durante 450 ms.
No se sustituye `event.swap` por una función asíncrona: la versión instalada de Astro no espera su resultado. Las
animaciones visuales de Astro se desactivan; GSAP es el único motor de la transición. Abortos, generaciones de navegación,
cambios de movimiento reducido y recuperación temporizada mantienen el contenido visible.

`src/lib/view-transitions/config.ts` centraliza el preset seleccionado (`smoke`), las propiedades GSAP iniciales y
finales de cada fase, tiempos, curvas y limpieza de estilos. `animation.ts` es el único adaptador GSAP y el controlador
independiente recibe operaciones de preparación, animación y restauración, sin conocer el tipo de movimiento.
La salida deriva 24 px a la derecha mientras desaparece y se desenfoca hasta 6 px; por detrás, la entrada parte de
24 px a la izquierda, transparente y desenfocada, y alcanza su posición nítida. Ambas usan `power2.out` durante 450 ms;
se limpian opacidad, transform y filter al terminar o cancelar.

`snapshot.ts` reconstruye únicamente nodos visuales con estilos calculados para conservar flex/grid y el tamaño y
scroll anteriores sin depender de la hoja de estilos entrante. No clona documentos, islas ni atributos de hidratación:
los elementos personalizados y controles se sustituyen por nodos pasivos; se omiten scripts, ventanas modales,
valores de formulario, IDs, atributos privados y URLs CSS. La capa es fija, inerte, `aria-hidden` y no intercepta
eventos. El entrante es siempre el DOM real de Astro/React. La capa se vacía y elimina al completar la salida,
cancelar, fallar, activar movimiento reducido, enviar logout o abandonar el documento. No conserva pseudo-elementos,
imágenes ni superficies canvas/vídeo; la fidelidad visual requiere comprobación en navegador.

`navigation-guard` intercepta enlaces internos e historial antes del router y expone `navigatePage` para las
navegaciones programáticas. El editor de Familia registra y retira su comprobación de cambios pendientes junto al
aviso nativo `beforeunload`. Cancelar `astro:before-preparation` no sirve para rechazar una salida: Astro lo interpreta
como navegación nativa, por lo que la confirmación ocurre antes de entrar al router. Al cancelar un recorrido del
historial, una segunda navegación restaura el índice y ambos eventos se ocultan al router para preservar su estado.

Las islas React no usan `transition:persist`: se desmontan al cambiar de página y reciben datos SSR nuevos. Los scripts
de login y Three.js se inicializan en `astro:page-load` y se limpian antes del swap. Los diagnósticos compartidos se
instalan una vez y observan los eventos Astro en `document`. No existe un controlador cliente de tema que reiniciar:
el footer oscuro utiliza CSS.

El prefetch de Astro está desactivado explícitamente: las páginas privadas se solicitan al navegar y conservan
`private, no-store`, sin precargas de rutas administrativas ni caché cliente de documentos. Login y logout conservan
sus cambios de sesión de documento completo. Al restaurar un documento desde BFCache se fuerza una nueva lectura SSR.

`async-lifetime` invalida callbacks al desmontar una isla y cancela las esperas, sin abortar ni declarar revertidas las
mutaciones administrativas publicadas. `reveal-requests` invalida primero la petición anterior, también ante un token
vacío, y comprueba identidad de petición, token, entrada, ruta y query antes de aplicar respuestas.

El panel de envíos registra una exclusión en memoria por edición mediante `delivery-operation`: el lote HTTP publicado
mantiene la exclusión hasta resolver o rechazar, aunque la isla desaparezca. Se detienen el bucle y el cooldown al salir;
no hay refresh ni copia al portapapeles desde callbacks desmontados. Al remontar se conserva la clave/cursor del intento
y se exige una lectura autorizada nueva después de finalizar la petición anterior. El registro no conserva datos de
entregas, destinatarios ni tokens, no comparte estado entre peticiones SSR y desaparece al abandonar el documento.
Los leases e idempotencia del servidor siguen siendo la autoridad para peticiones inciertas y concurrencia entre
documentos; no se equipara el fin del transporte a ausencia de entrega.

### Aplicación

`src/actions` representa casos de uso como mantener la familia, crear una edición, generar un intento o enviar notificaciones. Es el punto
adecuado para coordinar dominio, persistencia y proveedores.

Los casos de uso administrativos comprueban el registro del administrador e incorporan bloqueos y transacciones. No se exponen escrituras directas de queries como acciones sin autorización.

### Dominio

- `src/services/draw`: reglas, generación y validación del sorteo.
- `src/services/notifications`: selección de canales y envío.

El motor de sorteo es independiente de Astro y de la base de datos. Esta separación debe conservarse para facilitar
pruebas.

### Persistencia

- `src/db/schema.ts`: schema relacional.
- `src/db/client.ts`: conexión Postgres.
- `src/db/queries`: operaciones de lectura y escritura.
- `drizzle`: migraciones generadas por Drizzle.
- `drizzle/meta`: snapshots versionados de las migraciones.

### Infraestructura

`src/lib` contiene entorno, hashing, tokens y clientes de Supabase, Gmail y Kapso. Las claves privadas no deben
atravesar el límite del servidor.

## Flujos principales

### Acceso administrativo

1. El organizador envía email y contraseña a `/api/auth/login`.
2. El servidor valida las credenciales con Supabase y escribe las cookies SSR.
3. El middleware obtiene el usuario autenticado.
4. La aplicación busca primero su UUID en `admin_users.auth_user_id`.
5. Para una fila legacy aún no enlazada, usa el email como fallback y guarda el UUID de forma atómica.
6. Si está autorizado, permite acceder a las rutas administrativas.

### Sorteo objetivo

1. La aplicación resuelve la configuración de núcleos y participantes de la edición.
2. El dominio valida roles adultos, aportaciones infantiles individuales, bebés, reglas y exclusiones. Los dos repartos se guardan en la misma transacción; cada bebé recibe dos regalos de núcleos distintos y ajenos al suyo.
3. Dentro de una transacción crea un intento numerado, snapshots de personas y unidades, asignaciones personales y de bebés y tokens.
4. El intento vigente alimenta las entregas y revelaciones.
5. Una revocación conserva la auditoría, invalida tokens y devuelve la edición a preparación.

### Revelación

1. El participante abre `/r#token`.
2. El cliente retira el fragmento sin borrar el estado de navegación de Astro y conserva el token solo en memoria,
   indexado por entrada de historial; solicita preparación sin receptor. Un nuevo fragmento reemplaza el token de
   esa entrada. La navegación cliente atrás/adelante puede prepararlo de nuevo, pero recargas y cambios de sesión
   descartan esta memoria y requieren el enlace original. No se conservan preparaciones ni receptores entre páginas.
   Los enlaces con otro fragmento en la misma ruta notifican a la isla después de actualizar el historial: `pushState`
   no emite `hashchange` por sí solo, y Astro no ejecuta `astro:page-load` para ese cambio.
3. El servidor busca por SHA-256 y comprueba la vigencia del intento.
4. Una acción explícita de apertura obtiene el receptor y registra la primera apertura atómicamente.

## Decisiones arquitectónicas vigentes

- SSR para mantener base de datos, claves y reglas sensibles en servidor.
- React solo donde aporta interacción.
- Tokens aleatorios con hash para búsqueda y ciphertext AES-256-GCM para entrega autorizada.
- Supabase obligatorio para la app; las guardas rechazan compartir Production desde desarrollo/Preview. El provisionamiento de proyectos independientes queda fuera del código.
- shadcn/ui y Tailwind CSS 4 como base de componentes; CSS propio limitado a composición y superficies.
- Textos de producto en español.
- No incorporar dependencias si la plataforma o los patrones existentes resuelven el problema.

Las decisiones aún abiertas están centralizadas en [decisions.md](./decisions.md).

El fondo Three.js se importa dinámicamente cuando el navegador queda libre. Pantallas pequeñas, ahorro de datos y movimiento reducido usan un regalo SVG estático sin descargar Three.js. Los recursos WebGL se liberan al salir y se reinicializan al restaurar una página desde la caché de navegación.

Las lecturas administrativas se acotan por pantalla: el historial no carga el censo, Familia no carga ediciones y la pantalla de sorteo no consulta entregas ni logs. Envíos obtiene el intento vigente sin cargar configuración ni censo. No existe caché global de datos privados entre usuarios.

La preparación pública obtiene únicamente identidad del regalador y apertura en una consulta. La apertura resuelve receptor y registra primera apertura mediante una sola sentencia SQL; mantiene un bloqueo compartido sobre el intento y exclusivo sobre la asignación, coordinándose con revocaciones sin serializar las aperturas de personas distintas.

## Casos de uso autorizados

Las rutas administrativas llaman a `adminData`, `familyNames`, `editionData`, `editionRules`, `drawLifecycle` o `notifications`; no existen wrappers de escritura sin autorización ni un envío masivo alternativo sin reserva de intentos. `editionData` conserva las reexportaciones del ciclo de sorteo para compatibilidad interna. Las escrituras de censo adquieren primero el bloqueo de familia, antes de consultar o bloquear hijos; generación, revocación y reglas usan el mismo orden. Las consultas públicas de revelación proyectan únicamente la preparación o realizan la apertura atómica. La política de canales y formato de teléfono se comparte entre servidor y formularios en `src/lib/contact.ts`.
