# Autenticación y seguridad

## Modelo de acceso

Hay dos superficies:

- **Administración:** requiere sesión de Supabase y pertenecer a `admin_users`.
- **Revelación:** es pública, pero requiere conocer un token secreto de alta entropía.

Los participantes no crean cuenta.

## Flujo de contraseña

1. El organizador escribe su email y contraseña en `/login`.
2. `/api/auth/login` valida el payload y llama a `signInWithPassword` desde el cliente SSR de Supabase.
3. Supabase devuelve la sesión y el cliente de servidor escribe sus cookies.
4. El middleware obtiene el usuario y busca primero su UUID en `admin_users.auth_user_id`.
5. Si la fila es legacy y `auth_user_id` sigue a `NULL`, puede coincidir por email y enlaza el UUID de forma atómica.
6. Sin sesión redirige a `/login` o responde `401`; una sesión sin administrador autorizado recibe `403`.

No existe alta pública. Las cuentas se crean de forma controlada en Supabase, se añaden a `admin_users` y reciben o
restablecen su contraseña mediante `npm run admin:set-password -- --user-id <uuid>`.

## Rutas protegidas

- `/`
- `/inicio`
- `/familia`
- `/sorteo`
- `/envios`
- Prefijo `/ediciones`
- Prefijo `/api/admin`

Todo nuevo endpoint administrativo debe vivir bajo `/api/admin` o aplicar una protección equivalente.

## Autorización

Las páginas y APIs `GET`/`HEAD` verifican firma y caducidad mediante `getClaims()` de Supabase, que reutiliza las claves públicas JWKS; con claves simétricas o renovación puede requerir red. No se decodifican cookies sin verificar. La pertenencia a `admin_users` se consulta en cada petición. Una sesión revocada puede seguir leyendo hasta caducar su JWT; eliminar el permiso administrativo sigue bloqueando la siguiente petición. Las mutaciones conservan `getUser()` remoto.

Todos los administradores autorizados comparten una única familia y todas sus ediciones. La cuenta identifica al actor de cada operación; no delimita un espacio de datos privado.

Cada operación administrativa obtiene el administrador desde la sesión, nunca desde el payload, y comprueba en servidor que sigue registrado en `admin_users`. Lecturas, censo, configuración de ediciones, generación, revocación, envíos y recuperación de enlaces usan el mismo criterio. Las cuentas sin autorización siguen recibiendo `401` o `403` desde el middleware; los casos de uso tampoco aceptan UUID ajenos a `admin_users`.

`families.owner_admin_id` se conserva como referencia histórica del creador, no como permiso exclusivo. Los campos de creación, generación, revocación y auditoría conservan al administrador que ejecutó cada operación. Los bloqueos de familia y edición y la revisión del censo siguen coordinando cambios concurrentes entre cuentas.

La creación inicial de familia bloquea la tabla durante su comprobación e inserción y rechaza una segunda creación con `FAMILY_ALREADY_EXISTS`, incluso si la petición concurrente viene de otro administrador. Las instalaciones históricas con varias familias requieren una consolidación operativa explícita; el despliegue no elimina datos automáticamente.

El UUID es la identidad estable. El fallback por email solo puede reclamar filas cuyo `auth_user_id` sea nulo; una
coincidencia de email nunca sustituye un UUID ya enlazado. Un índice único impide enlazar el mismo UUID a dos
administradores.

## Tokens de revelación

- Se crean con 32 bytes aleatorios y se codifican como Base64 URL-safe.
- La URL lleva el token en el fragmento `#`, que no se envía como path HTTP.
- La base guarda SHA-256 y una copia cifrada AES-256-GCM.
- La búsqueda calcula el hash recibido.

El token funciona como credencial: quien posee la URL puede ver la asignación. Por ello:

- No debe aparecer en logs, analítica, trazas, capturas de error ni documentación.
- Debe enviarse solo por canales autorizados.
- Debe definirse cómo invalidarlo al regenerar.
- Las URLs en claro solo deben vivir el tiempo imprescindible para entregarlas.

El panel administrativo también permite consultar el receptor sin usar el enlace público: la tabla carga los nombres bajo la autorización administrativa existente y los oculta visualmente hasta pulsar el ojo. No añade peticiones, permisos ni auditoría específicos, y no marca el enlace como abierto. Cualquier administrador autorizado puede inspeccionar esos datos aunque no pulse el ojo; esa ocultación no es una protección de seguridad.

## Variables y secretos

### Públicas

- `PUBLIC_SUPABASE_URL`
- `PUBLIC_SUPABASE_ANON_KEY`

### Solo servidor

- `DATABASE_URL`
- `REVEAL_TOKEN_ENCRYPTION_KEY`
- `GMAIL_USER`
- `GMAIL_APP_PASSWORD`
- `RESEND_WEBHOOK_SECRET` (solo callbacks históricos)
- `KAPSO_API_KEY`
- `KAPSO_PHONE_NUMBER_ID`
- `KAPSO_TEMPLATE_NAME`
- `KAPSO_TEMPLATE_LANGUAGE`
- `KAPSO_WEBHOOK_SECRET`
- `KAPSO_TEST_RECIPIENT_PHONE`

### Aplicación

- `APP_URL`

### Operación local

- `SUPABASE_SECRET_KEY` o `SUPABASE_SERVICE_ROLE_KEY`, opcionales en el entorno de terminal porque el comando de
  contraseña puede solicitarlas de forma oculta.

Las variables de servidor no pueden importarse en componentes cliente, incorporarse a HTML, enviarse en JSON ni
registrarse. `.env` y `.env.local` están ignorados por Git. Las claves administrativas de Supabase no forman parte
de `AppEnv` y no deben configurarse en Vercel.

## Cookies y sesiones

- El login conserva el formato de cookies administrado por Supabase SSR, incluidas sus opciones `Secure` en
  producción.
- La redirección `next` se limita al mismo origen; destinos externos o mal formados vuelven a `/`, la página de ediciones.
- Los errores de credenciales son genéricos para no revelar si existe un email.
- Cambiar el método de login no invalida por sí mismo las cookies existentes. Asignar o cambiar la contraseña desde
  la API administrativa puede revocar las sesiones de ese UUID y exigir una nueva autenticación.

El cliente SSR utiliza `getAll` y `setAll`, conserva cookies segmentadas y aplica sus opciones también al cerrarlas.

## Riesgos y operación pendiente

El cierre de sesión local vive en `POST /api/auth/logout`. Los errores de credenciales no enumeran usuarios. Los enlaces se invalidan por revocación o eliminación del intento; no existe aún expiración automática. Retención de auditoría sigue por definir. RLS, límites distribuidos y auditoría requieren las migraciones descritas más abajo; no se afirma que estén activados en el servicio real.

## Diagnósticos de errores

Los logs técnicos conservan evento, identificadores, tipos de error conocidos y códigos de sistema permitidos. No serializan mensajes arbitrarios de excepciones, SQL, parámetros ni mensajes de causas: una expresión de redacción no puede garantizar la eliminación de nombres, teléfonos o contraseñas arbitrarias. El campo raíz `message` contiene únicamente el nombre controlado del evento.

El contrato de identidad, campos permitidos y correlación está en [observabilidad](./observability.md). El UUID se obtiene de Supabase verificado; las cookies, contactos y cabeceras del cliente no se usan como prueba de identidad. Antes de cerrar sesión se intentan verificar sus claims, con fallback de red si el SDK lo requiere y un máximo de 750 ms. Se usa un cliente independiente para que su bloqueo interno no retrase el logout si la identificación queda pendiente.

## Acceso directo a tablas

La migración `0008_restricted_public_access.sql` habilita RLS sin políticas públicas y revoca privilegios de `PUBLIC`, `anon` y `authenticated` en las tablas de aplicación. El servidor necesita una conexión propietaria o con `BYPASSRLS`; Supabase Auth no necesita acceso a estas tablas. La migración debe aplicarse después de verificar ese rol y disponer de backup. La existencia del SQL no acredita su aplicación en Supabase.

## Límites HTTP y CSP

Las mutaciones comprueban `Origin`, tamaño real del cuerpo y límites por minuto: login 10, logout 30, revelación 60 y administración 120 por dirección de cliente. La dirección solo se transforma en HMAC, nunca se persiste en claro. La migración opcional `0010_request_rate_limits.sql` activa contadores compartidos entre funciones; sin aplicarla existe un límite de memoria por instancia, que no garantiza un límite global en serverless. La app registra ese modo degradado sin bloquear el esquema anterior. Los registros caducados se limpian en lotes.

Las respuestas sensibles usan `private, no-store` también para CDN, `no-referrer`, `nosniff`, bloqueo de frames y `noindex`. Astro genera hashes CSP para scripts y estilos de producción; los atributos de estilo necesarios para colores y drag and drop se permiten mediante `style-src-attr`, sin habilitar scripts inline arbitrarios. CSP se valida en el handler compilado mediante `test:ssr`; el servidor de desarrollo de Astro no la aplica. La configuración no depende de NODE_ENV, que puede no estar definido al leer astro.config.

`build.inlineStylesheets: "never"` mantiene las hojas CSS extraídas como archivos externos del mismo origen, autorizados por `style-src-elem 'self'`. Evita depender de hashes inline específicos de cada ruta durante la navegación con `ClientRouter`: la CSP del documento inicial sigue vigente aunque cambie la página. No se relaja la política de elementos ni se eliminan los hashes de los bloques internos que Astro necesita. La regresión unitaria protege esta configuración; la comprobación funcional requiere navegar entre páginas en una versión compilada con CSP activa, no solo refrescarlas o ejecutar `test:ssr`.

## Auditoría administrativa

`audit_events` registra generación, revocación, solicitudes de envío y acceso autorizado a enlaces de respaldo. Conserva solo tipo de evento, UUID del administrador, edición, reparto, asignación opcional y fecha. No almacena enlaces, tokens, destinatarios ni texto libre. Los identificadores sobreviven a la eliminación del histórico; no tienen claves foráneas con borrado en cascada.

La migración `0011_audit_events.sql` está preparada, no aplicada al Supabase compartido. Sin tabla se emite un aviso técnico y el contador de copias se muestra desconocido; con tabla cuenta las copias registradas desde su activación más los registros manuales legacy. Las copias anteriores a esa fecha no pueden reconstruirse. La generación y revocación insertan el evento dentro de su transacción; el acceso al enlace lo registra antes de devolverlo. La retención y consulta operativa requieren una política del propietario, sin eliminación automática por la app.

Referencia de CSP: [configuración oficial de Astro](https://docs.astro.build/en/reference/configuration-reference/#securitycsp).
