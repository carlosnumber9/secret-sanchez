# Recorrido completo del reparto

Guía canónica del comportamiento **implementado** para agentes y organizadores. La versión breve para usar
la aplicación está en `/ayuda`, protegida para administradores. Este recorrido no autoriza operaciones reales,
migraciones ni envíos: esas acciones requieren su autorización correspondiente.

## 1. Entrar y preparar Familia

Un administrador autorizado inicia sesión con email y contraseña. Todos los administradores comparten el mismo
censo y las mismas ediciones; no son espacios privados del creador.

En **Familia**, crear los núcleos reales y sus integrantes, marcar quién es bebé y revisar nombres y contactos.
Los bebés reciben regalos, no regalan ni tienen contacto propio. El teléfono necesita prefijo internacional;
no se deduce el país. Los contactos y preferencias del censo sirven de base para nuevas ediciones.

El censo guarda por acción: los contactos al perder foco, los nombres mediante el tick o Intro y las preferencias
al pulsar su icono. No hay un guardado global. Esperar a que termine el guardado y resolver cualquier error antes
de continuar. Elegir Email o WhatsApp no envía nada.

## 2. Crear o abrir una edición

En **Ediciones** (`/`), crear una edición con nombre libre o abrir la fila correspondiente. El historial es una
tabla de nombre, estado y papelera; no una colección de tarjetas.

Cada edición tiene dos pestañas:

| Fase | Ruta | Disponibilidad |
| --- | --- | --- |
| Participantes | `/ediciones/[id]` | Configuración, generación, reversión e intentos anulados. |
| Estado del reparto | `/ediciones/[id]/envios` | Se habilita cuando existe un reparto vigente. |

El nombre y estado de la edición permanecen sobre ambas fases. Son enlaces nativos de navegación, no tabs ARIA.
La ruta antigua `/ediciones/[id]/sorteo` solo redirige a la fase correspondiente; visitarla no genera ni envía.

## 3. Seleccionar participantes y roles

En **Participantes**, activar las unidades y marcar **Participa** para las personas de esta edición.
Una unidad desactivada excluye a todos sus integrantes, aunque sus casillas personales sigan marcadas.
No se borra a nadie del censo por excluirlo de una edición.

Las casillas se guardan automáticamente. Mientras guarda una unidad, sus controles quedan bloqueados bajo un velo
local suave; las demás unidades siguen disponibles. Un rechazo restaura el valor previo y muestra el error.
Esperar a **Configuración guardada.** y a que desaparezca el guardado antes de generar.

### Reparto adulto

- **Regala a adultos** y **Recibe de adultos** son roles independientes.
- Si hay reparto adulto, hacen falta al menos dos regaladores y el mismo número de receptores.
- Cada regalador tendrá un receptor y cada receptor un regalador. Nadie se regala a sí mismo.
- Las ediciones nuevas evitan el mismo núcleo; las anteriores conservan sus reglas y exclusiones dirigidas.
  El editor de reglas está oculto, aunque su contrato administrativo se conserva.
- Igualar los totales no garantiza solución: también deben existir destinatarios compatibles para todos.

Una persona adulta activa necesita al menos un rol: regalar a adultos, recibir de adultos o regalar a bebés.
Puede haber ediciones adultas, infantiles o mixtas.

### Reparto infantil

- Cada bebé activo recibe exactamente dos regalos.
- **Regala a bebés** es independiente de los roles adultos: cada adulto seleccionado aporta un solo regalo infantil.
- Seleccionar exactamente dos adultos por bebé activo: seis bebés requieren doce adultos distintos.
- Los dos regaladores de cada bebé deben pertenecer a núcleos distintos y ninguno al del bebé.
- Un núcleo puede aportar varios adultos, pero como máximo uno por bebé ajeno. Su capacidad está limitada por
  el número de bebés de otros núcleos y debe encajar con la de todos los demás núcleos.

No basta con llegar al total: si todos los adultos disponibles vienen del mismo núcleo, no pueden cubrir dos regalos
para un mismo bebé. El motor comprueba la solución global, sin relajar restricciones ni guardar resultados parciales.
No inventar unidades ni mover personas ficticiamente para eludir estas restricciones.

### Canales por edición

Revisar las columnas **Email** y **WhatsApp** de cada adulto que regala en cualquiera de las capas.
Estos canales son propios de la edición, no una orden de envío. Se pueden elegir ambos.
El dato correspondiente debe existir y ser válido en Familia; cada regalador necesita al menos un canal automático
para poder generar, aunque después se utilice la copia de respaldo.

WhatsApp está integrado mediante Kapso, pero su uso requiere credenciales completas, plantilla aprobada y webhook
configurado. Fuera de Production también necesita teléfono seguro de pruebas. Marcar la casilla no activa al
proveedor ni demuestra que esté operativo; la generación rechaza configuración incompleta.

## 4. Generar, sin enviar

Pulsar **Realizar reparto** en Participantes y aceptar la confirmación. El botón espera a que terminen los guardados
y la generación bloquea la configuración. Los avisos de roles ayudan a preparar la selección, pero la comprobación
definitiva de contactos y viabilidad ocurre en servidor al solicitar la generación; no asumir que el botón habilitado
garantiza un reparto válido.

La aplicación valida ambas capas y guarda ambas o ninguna en una transacción. Crea un intento vigente, snapshots
de nombres, contactos, núcleos, roles y canales, y un enlace secreto distinto por asignación.
**No envía email ni WhatsApp.** Editar después el censo no reescribe los contactos del intento guardado.

Al terminar, se actualizan el estado y los bloqueos y se habilita Estado del reparto, sin recargar el documento.
Pulsar la pestaña **Estado del reparto** permite abrir esa fase. Si la generación fue confirmada pero falla la lectura posterior,
usar **Actualizar datos (solo lectura)**: no volver a generar para resolver un error de actualización.

## 5. Revisar Estado del reparto

Las entregas se separan en dos tablas, sin columna Regalo, con una fila por encargo, no necesariamente una por persona:

- **Sorteo principal** contiene los encargos del reparto adulto.
- **Sorteo para bebés** contiene los encargos del reparto infantil.
- Los controles de envío y la selección se comparten entre ambas tablas.
- La primera fila después de cada cabecera permite seleccionar o deseleccionar todos los encargos de esa tabla sin cambiar la selección de la otra; la casilla muestra un estado parcial si solo hay algunos marcados.
- Un adulto con ambos roles puede tener dos encargos y dos enlaces distintos; no compartir uno como sustituto del otro.
- **Familiar asignado** comienza como **Oculto**; el ojo muestra u oculta el nombre de esa fila.
- En la tabla infantil, la columna se llama **Bebé asignado**. Al mostrarla, cada encargo indica **Nombre - Regalo 1** o **Nombre - Regalo 2**, igual que su enlace de revelación.
- Email y WhatsApp tienen estados independientes. Email pendiente se llama **Pendiente de enviar**; WhatsApp, **Pendiente**.
- La columna Enlace distingue **Sin abrir** de **Enlace abierto**.

El ojo es una comodidad visual, **no una barrera de seguridad**: el receptor ya está precargado para el administrador.
No consulta una API ni añade auditoría y no marca el enlace como abierto. Los secretos de revelación mantienen
sus controles propios; ocultar un nombre no sustituye la autorización.

## 6. Enviar con una confirmación aparte

Revisar edición, encargos y entorno antes de elegir:

| Botón | Intención |
| --- | --- |
| Enviar pendientes | Enviar los canales pendientes del reparto vigente. |
| Reintentar fallidos | Volver a intentar los fallos confirmados. |
| Reenviar seleccionados | Reenviar los encargos marcados explícitamente; puede duplicar mensajes ya recibidos. |

Cada acción pide confirmación propia. En Production advierte que enviará mensajes reales a la familia.
Fuera de Production los mensajes se redirigen obligatoriamente a destinatarios seguros configurados, nunca a los
contactos guardados. La guarda no equivale a permiso para probar proveedores ni permite usar datos productivos desde local.

Esperar a que finalice el progreso por lotes. **Enviado** en email confirma aceptación SMTP, no entrega al buzón ni
lectura. Apertura del enlace y estados del canal son hitos distintos. Kapso actualiza WhatsApp mediante su webhook.

Un timeout o corte de conexión puede dejar **Resultado incierto**: el mensaje podría haber llegado.
No reintentar a ciegas ni interpretar el fallo del navegador como ausencia de envío. Comprobar el resultado operativo
antes de confirmar un reenvío seleccionado; SMTP no deduplica en el proveedor.

Si se abandona un envío, los lotes aún no publicados se detienen, pero un lote ya aceptado por el servidor puede
continuar. Volver no lo reanuda automáticamente: esperar y actualizar los estados antes de otra operación.

## 7. Actualizar estados o copiar un enlace

**Actualizar estados** consulta únicamente la base de datos de la aplicación y comprueba el intento vigente.
No envía, no reintenta mensajes ni consulta al proveedor. Los datos pueden cambiar por envíos, aperturas o webhooks;
este botón solo vuelve a leerlos. Si falla la lectura, se bloquean nuevos envíos hasta actualizar correctamente.
Si el reparto ya no está vigente, se informa y se deshabilitan los envíos.

El icono de **Copia de respaldo** obtiene el enlace de ese encargo para compartirlo en privado.
La obtención se audita en el servidor; no equivale a una entrega ni modifica el estado del canal o la apertura.
No pegar enlaces secretos en logs, capturas, documentación ni conversaciones públicas.

## 8. Abrir la revelación

El participante abre su enlace sin cuenta ni login y descubre su encargo mediante la interacción de revelación.
Cada enlace corresponde a una asignación concreta, adulta o infantil; debe conservarlo en privado.
La apertura pública se registra separadamente del envío. Los tokens de intentos revocados o ediciones eliminadas
no revelan información.

En un encargo infantil, el receptor se muestra como **Nombre - Regalo 1** o **Nombre - Regalo 2**.
El número distingue los dos regalos del mismo bebé dentro de ese intento; no indica prioridad ni orden de apertura.
Es estable al reabrir el enlace y ya se aplica a los repartos existentes, sin regenerarlos ni cambiar parejas o tokens.
Se calcula por orden ascendente de UUID de las asignaciones infantiles del mismo intento y receptor, usando las dos
asignaciones aunque se consulte un solo enlace. No se guarda ningún número ni se modifica el nombre original.
El nombre y su número solo aparecen al revelar, nunca en la preparación pública. Los encargos adultos conservan
el nombre sin sufijo; los emails y mensajes existentes no cambian.

La pantalla de revelación no permite seleccionar ni copiar texto mediante el navegador. Al entrar muestra un fondo
blanco vacío mientras prepara los datos, la página, las fuentes y la escena 3D; la espera está acotada y usa un icono
alternativo si WebGL, el modelo o el contexto gráfico no están disponibles. Después aparece la tarjeta con una escala
elástica y, tras una breve pausa, entran juntos el texto y la caja. Los errores y enlaces inválidos muestran un mensaje
con una entrada más breve. Con movimiento reducido se omiten las esperas y escalas de entrada.
La caja 3D existente rota suavemente en el sitio y el texto indica «Toca el regalo para revelar su nombre». El regalo
es un botón accesible por tacto, Enter y Espacio. Al activarlo, gira rápidamente, desacelera de frente, da un pequeño
salto y abre la tapa. El receptor no aparece hasta que termina la apertura y la API confirma que el enlace sigue vigente;
si la API tarda, la caja mantiene la tapa abierta. Entonces el nombre emerge desde la boca real del modelo 3D y viaja
hacia su posición final mientras la caja amplía y desvanece su imagen. El recorrido dura un segundo, con una salida
inicial de 0,3 segundos. El origen se proyecta desde la cámara 3D y se adapta al viewport. El confeti empieza tras la
apertura y la confirmación de API. Si la API falla, la escena se reinicia y se puede reintentar sin mostrar un receptor
anterior. Si WebGL o el modelo fallan, la interacción conserva un icono de regalo pulsable y la revelación sigue
disponible. El movimiento reducido abre sin animar ni mostrar efectos decorativos. La presentación se centra como un
conjunto vertical y se adapta al alto y ancho del viewport; aún no se ha validado en dispositivos físicos iOS/Android. En simulación,
el aviso y el enlace de regreso quedan después de esa primera pantalla.
El encuadre inicial acerca el regalo dentro de una zona 4:3 para reducir el espacio vacío y mantener juntos el objeto y los textos. Tras revelar, el saludo muestra el nombre de quien regala seguido de coma, sin «Hola».
La simulación administrativa comparte la presentación, pero abre solo su pareja localmente.

Las simulaciones administrativas permiten ver la presentación sin abrir enlaces reales ni modificar el reparto.
No son una verificación de notificaciones, tokens o asignaciones persistidas; ver [simulaciones](./reveal-simulation.md).

## 9. Revertir para corregir y volver a generar

En Participantes, pulsar **Revertir reparto**. El modal permite **Cancelar** o **Revertir**, sin frase escrita
ni motivo. Conserva el intento y su historial, invalida los enlaces anteriores y permite volver a editar la edición.
No retira mensajes enviados o en curso ni borra lo que alguien ya vio.

Tras corregir participantes, roles o contactos y canales, generar de nuevo y confirmar un envío nuevo si procede.
El nuevo intento tiene otros enlaces; los antiguos no sirven para el nuevo resultado.
Si la reversión está confirmada pero falla la actualización, **Actualizar datos (solo lectura)** repite solo la consulta.
Las ediciones archivadas siguen sin ser editables.

## 10. Eliminar una edición no es revertirla

En Ediciones, usar la papelera al final de la fila y confirmar **Eliminar edición**.
Está disponible para cualquier estado y para todos los administradores autorizados.

El borrado es permanente: elimina la configuración, los intentos, las asignaciones y el historial de envíos de esa edición;
invalida sus enlaces y no permite recuperarla desde la app. Conserva el censo familiar, otras ediciones y la auditoría
existente. Afecta a todos los administradores y tampoco puede retirar mensajes ni información ya vista.
Para corregir un reparto conservando la edición, usar la reversión, no la papelera.

## Mapa de código para agentes

| Responsabilidad | Código |
| --- | --- |
| Protección de Ayuda y administración | `src/middleware.ts` |
| Cabecera y navegación de fases | `src/components/react/EditionPhaseTabs/EditionPhaseTabs.tsx` |
| Configuración, bloqueos y actualización tras generar/revertir | `src/components/react/EditionWorkspace/EditionWorkspace.tsx` |
| Guardado por unidad y resumen de roles | `src/components/react/EditionConfigurator/EditionConfigurator.tsx` |
| Confirmación de generación | `src/components/react/DrawGenerator/DrawGenerator.tsx` |
| Validación y persistencia de ambas capas, revocación | `src/actions/drawLifecycle.ts`, `src/services/editions/configuration.ts`, `src/services/draw/` |
| Envío, lectura de estados, ojo y copia | `src/components/react/DeliveryStatusPanel/DeliveryStatusPanel.tsx` |
| Modal de reversión | `src/components/react/RevokeDraw/RevokeDraw.tsx` |
| Instrucciones dentro de la app | `src/pages/ayuda.astro` |

Las tablas de ambas fases tienen scroll local y ejes fijos: cabeceras arriba, nombres a la izquierda y esquina sobre
ambos. En móvil hasta 720 px, el detalle de edición aplana tarjetas y deja las tablas de borde a borde sin ensanchar
la página. El scroll vertical continúa hacia la página al llegar al límite de una tabla.
El contenedor de entregas posiciona y recorta sus textos absolutos `sr-only` para que no alarguen el documento tras
el footer; no se usa un parche global de overscroll para ocultar el problema.

Contratos e invariantes detallados: [API](./api-and-routes.md), [motor](./draw-engine.md),
[notificaciones](./notifications.md) y [UI](./ui-ux.md).
