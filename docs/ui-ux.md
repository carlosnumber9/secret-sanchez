# UI y experiencia

## Dirección actual

La base visual implementada usa el preset shadcn `bgo6OSRWs` (`base-rhea`): paleta stone con primario rojo,
tipografías Outfit y Noto Sans, radios amplios y componentes compactos basados en Base UI. La prioridad es que un
organizador no técnico pueda completar el sorteo sin interpretar conceptos internos.

El fondo común usa un tono piedra cálido, con dos degradados radiales estáticos muy tenues: rojo en la esquina
superior izquierda y dorado en el lateral derecho. Las tarjetas y popovers conservan superficies claras para separar
el contenido sin contrastes fuertes. El texto secundario se oscurece ligeramente para mantener la legibilidad sobre
el fondo teñido; las superficies del tema oscuro no incorporan estos degradados.

Los contenedores adaptan el preset: tarjetas, paneles, filas y cabecera usan los mismos
colores semánticos con una translucidez contenida, saturación suave y `backdrop-filter`. Los tokens de vidrio viven
en `src/styles/tokens.css` y también alimentan la primitiva `Card`; el resto de controles debe mantenerse alineado con
el preset.

El layout base incorpora un regalo 3D ambiental de Kenney. Se mantiene desenfocado y con baja opacidad en una capa
fija situada siempre detrás de la interfaz. Rota y rebota por el viewport, puede salir parcialmente de pantalla y no
captura interacción. La animación se detiene cuando la pestaña queda oculta y se muestra estática si el sistema
solicita movimiento reducido.

## Navegación

La administración dispone de dos destinos principales:

- Ediciones, en `/`.
- Familia.

Cada edición mantiene su nombre y badge de estado sobre dos pestañas con aspecto de carpeta: «Participantes» (`/ediciones/[id]`) y «Estado del reparto» (`/ediciones/[id]/envios`). Son enlaces nativos dentro de navegación, con `aria-current="page"` en la fase activa, no un widget ARIA de tabs. Sin reparto vigente, la segunda es texto no enlazado con `aria-disabled` y ayuda visible. `/ediciones/[id]/sorteo` solo redirige a Participantes sin reparto o a Estado del reparto si existe; no genera ni envía.

Un botón circular «?» en la barra superior abre `/ayuda`, una guía protegida para administradores con pasos numerados desde Familia hasta la revelación y preguntas frecuentes de envío incierto, reversión, borrado y contactos congelados. Usa las etiquetas de las dos fases y de sus acciones reales. La referencia detallada para agentes y organizadores es [Recorrido completo del reparto](./draw-walkthrough.md).

La barra superior muestra a la derecha el nombre del administrador conectado (`admin_users.name`) y un punto verde de sesión activa, con texto equivalente para lectores de pantalla. En móvil se mantiene junto a la marca, por encima de los enlaces. Los nombres largos se truncan visualmente y se pueden consultar completos en el tooltip. Este indicador refleja la sesión validada al cargar la página, no una comprobación continua.

La revelación utiliza un layout público separado y no muestra navegación administrativa.

### Transiciones comunes

El layout base instala `ClientRouter` de Astro para todas las vistas, incluidas Familia, login y revelación. Al cambiar
de sección, GSAP disuelve una capa visual estática del `main` saliente como humo: deriva 24 px a la derecha,
pierde opacidad y aumenta su desenfoque hasta 6 px. Simultáneamente, el nuevo `main` real aparece por detrás desde
24 px a la izquierda, pasando de transparente y desenfocado a nítido en su posición final. Ambos movimientos duran
450 ms con curva suave `power2.out`, sin esperar a que desaparezca el anterior. El contenedor común
recorta el desbordamiento horizontal para no crear scroll durante el movimiento.
Cabecera, footer y fondo no forman parte de la transición. La página anterior
permanece visible mientras se solicita el HTML SSR nuevo; cada navegación sigue pasando por el middleware y no
mantiene una caché cliente de páginas administrativas.

El tipo de animación seleccionado, las propiedades GSAP de salida y entrada, sus duraciones y curvas y las propiedades
que se limpian al finalizar viven únicamente en `src/lib/view-transitions/config.ts`. Para ajustar el movimiento o
añadir otro preset se edita ese archivo; el router y los componentes no contienen llamadas GSAP particulares.

La capa saliente conserva dimensiones, scroll y estilos de layout, pero no es otra isla React: es inerte, no contiene
IDs ni atributos privados o valores de formularios y se elimina en cuanto termina su salida. No intercepta clics
ni mantiene peticiones activas. La entrada inicial también usa el movimiento suave de entrada durante 450 ms.
`prefers-reduced-motion` omite ambos efectos, incluso si cambia
durante una transición. El contenido no se oculta mediante CSS inicial: sin JavaScript sigue visible y los enlaces
mantienen navegación nativa. Al cancelar, solapar o fallar una navegación se eliminan los tweens y se recupera la
visibilidad; una recuperación de seguridad evita que un error en scripts entrantes deje el contenido oculto.

Familia conserva el aviso nativo para recargar, cerrar la pestaña o enviar el logout. Dentro del router, los enlaces y
la navegación programática de la app piden confirmación si hay cambios o guardados pendientes. Al cancelar
Atrás/Adelante se vuelve a la entrada original del historial antes de que Astro sustituya el contenido; no se guarda
ni se descarta el borrador. Los formularios React siguen gestionando sus propias mutaciones, sin convertirse en
navegaciones del router.

El índice de referencia del historial se sincroniza también al navegar mediante enlaces y código, incluidos los
fragmentos que Astro cambia sin emitir `astro:page-load`. No se actualiza durante la restauración de una salida
cancelada.

El login mantiene su petición de autenticación y su redirección de documento completo para estrenar la sesión SSR;
el logout mantiene su POST nativo. Estas mutaciones de sesión no retrasan el envío con un fundido de salida; su
destino sí usa la entrada común. Una restauración desde la caché de documentos del navegador fuerza una nueva
lectura SSR, sin reutilizar una pantalla administrativa de una sesión anterior.

Los cambios de fragmento dentro de una misma página no son cambios de sección y no llevan fundido. En `/r`, otro
fragmento prepara el nuevo regalo sin conservar el receptor anterior. El token se retira conservando el índice de
Astro y solo queda en una tabla en memoria asociada a esa entrada: Atrás/Adelante dentro del documento puede volver a
prepararlo, pero nunca guarda tokens ni datos del receptor en `history.state`, `sessionStorage` o `localStorage`.
Se descartan las entradas futuras al crear otra rama del historial y toda la memoria al salir del documento,
visitar login o enviar logout. Recargar, restaurar un documento o volver tras autenticar requiere abrir de nuevo el
enlace original con su fragmento.

Todas las páginas comparten un footer sencillo con el tema oscuro y el texto «Para cualquier consulta, puedes contactar con Carlos Pinedo Sánchez.». En administración, el cierre de sesión se muestra justo encima como un icono sin borde ni fondo, con foco visible y tooltip «Cerrar sesión». No aparece en el navbar ni en las páginas públicas.

El footer cierra el flujo natural de la página, sin fijarlo ni limitar la altura del contenido.
El área desplazable de entregas establece un contexto de posicionamiento propio para que los textos
absolutos ocultos de los botones del ojo no escapen de su recorte ni alarguen el documento por debajo del footer.
Las tablas conservan la propagación vertical hacia la página al alcanzar sus límites.
No se aplica un parche global de overscroll: el recorte y posicionamiento se resuelven en el contenedor local.

## Responsabilidad de cada pantalla

### Login

- Explicar que el acceso está reservado a organizadores autorizados.
- Solicitar email y contraseña con autocompletado apropiado.
- Informar de validación, error o exceso de intentos.
- Evitar revelar si el email pertenece a la allowlist.

### Ediciones

- Mostrar el historial de ediciones en una tabla sencilla en la página principal: nombre, estado y papelera, sin tipo ni fecha. Las tres columnas se mantienen en móvil, con nombres largos ajustados a varias líneas y sin desplazamiento horizontal.
- Permitir crear una edición desde un diálogo HTML nativo sobre el historial y abrir las ya existentes.
- Toda la fila enlaza a la edición mediante un enlace nativo accesible por teclado, salvo la papelera independiente. En escritorio con ratón, el hover tiñe suavemente la fila de blanco al 18 % y desliza desde la izquierda hasta el centro del espacio entre el nombre y la papelera el texto gris tenue «Haz click para abrir», con opacidad de 0 a 0,8 y transición de 900 ms con `ease`. El nombre permanece visible. En móvil o con puntero táctil, la indicación permanece visible sin animación, alineada a la derecha junto a la papelera en una línea inferior que no tapa las columnas. Su tamaño se adapta al espacio disponible en cualquier ancho y puede envolver el texto para evitar recortes. La preferencia de movimiento reducido desactiva las transiciones.
- Mostrar una papelera al final de cada fila, con tooltip y nombre accesible que identifica la edición; está disponible en cualquier estado.
- Confirmar el borrado permanente en un diálogo que identifica la edición y explica el alcance compartido, la eliminación del histórico y la invalidación de enlaces, sin exigir escribir una frase. «Cancelar» recibe el foco inicial.
- Bloquear la confirmación, el cierre del diálogo y el resto de papeleras mientras se elimina. Los errores conservan el diálogo para reintentar. Tras el éxito, retirar la fila sin recargar, anunciar el resultado y mostrar el estado vacío si era la última edición; una edición ya eliminada por otro administrador también se retira.
- Dirigir a Familia cuando todavía no existe el censo permanente.

### Familia

- Permitir crear la familia cuando todavía no existe el censo permanente.
- Mostrar encima de la primera unidad los totales de unidades, personas y bebés de toda la familia, aclarando en la frase que los bebés son parte del total de personas; los recuentos se actualizan tras las altas, borrados y cambios de bebé guardados, y muestran cero cuando la familia está vacía.
- Visualizar cada unidad con filas adaptables sin desplazamiento horizontal y columnas estables que acercan nombre y contactos. Desde 768 px, bebé, nombre, contactos y acciones se alinean verticalmente; email y teléfono ocupan una columna a la derecha del nombre, uno encima del otro. Por debajo de 768 px, los contactos pasan a una línea propia a todo el ancho para mantener los campos legibles; por debajo de 480 px las etiquetas se sitúan encima de cada input. Las filas de bebés omiten los contactos y los textos sobre roles.
- Abrir las altas de unidad y participante desde dos botones con icono y formularios en el mismo componente de diálogo reutilizado por el alta de ediciones. Los textos añadidos a los botones de alta, preferencia, reintento y eliminación solo se muestran desde 1024 px; en anchos menores se mantienen los iconos, nombres accesibles y tooltips.
- Exigir una unidad existente y seleccionada para dar de alta una persona; el formulario permite omitir el contacto y solo se habilita cuando el nombre y cualquier dato introducido son válidos.
- Editar email y teléfono en sus campos y guardarlos al perder foco solo cuando cambió el valor. El teléfono acepta espacios, guiones, paréntesis y prefijo `00`, que se normalizan a formato internacional con `+`; no se infiere el país de un número local. Los campos tienen etiquetas persistentes «Email» y «Teléfono», con «Opcional» como placeholder. La ayuda exterior explica el prefijo internacional y muestra un ejemplo al enfocar el teléfono; los errores aparecen junto al campo. Tras guardar se muestra durante tres segundos una marca verde local, también anunciada como estado accesible; un fallo mantiene el borrador y permite reintentar desde el propio campo.
- Editar los nombres de personas y unidades al pulsarlos: caja con el nombre actual y tick verde a la derecha. Clic fuera o Escape cancela sin aviso; el tick o Intro guarda solo ese nombre en base de datos y vuelve a texto al completar. Durante la petición muestra un spinner y bloquea los controles y tiradores de la familia. El editor de nombres de familiares tiene un ancho máximo de 13 rem, también para bebés. En móvil, la edición desplaza temporalmente las acciones a una línea inferior para conservar un ancho de entrada legible. Un error conserva la edición y permite reintentar. No hay botones de lápiz separados: el propio nombre incluye una pequeña indicación de edición, subrayado al pasar el cursor y foco visible. Tras guardar, aparece durante tres segundos una marca local de confirmación.
- Guardar altas, preferencias, cambios de bebé y borrados confirmados al ejecutar cada acción, y posiciones y cambios de unidad al soltar una persona. No hay botón de guardado global. Las peticiones se serializan y usan la última revisión confirmada, aplicando cada cambio sobre el censo ya guardado; los contactos que siguen en edición no se incluyen hasta perder foco o pulsar su preferencia. Un fallo conserva el texto del contacto para reintentar; un movimiento fallido restaura la disposición guardada.
- Advertir antes de abandonar la ruta cuando hay contactos modificados sin guardar o peticiones en curso: confirmación del router para enlaces e historial y diálogo nativo para abandonar el documento.
- Reordenar desde un borde izquierdo punteado tanto las filas de personas como las cabeceras de unidades, con soporte de ratón, touch y teclado. El borde completo actúa como botón accesible y tirador de 24 px de ancho, con indicador de agarre al pasar el cursor o recibir foco y tooltip descriptivo; las personas pueden cambiar de unidad y soltarse también en unidades vacías.
- Mostrar durante el arrastre un preview específico para la unidad o persona, indicar el destino válido y restaurar la disposición anterior si la operación se cancela o termina fuera de un destino.
- Reordenar unidades únicamente para organizar la vista actual, sin persistir ese orden; el orden y la unidad de las personas sí se guardan al soltarlas.
- Marcar bebés mediante un icono de 32 px al inicio de cada fila, sin borde ni fondo: verde para bebés y gris sin saturación y con contraste de control activo para adultos. Al hacer hover sobre un adulto, el icono adopta el verde de marcado. Los tooltips son «Marcar como bebé» y «Marcar como adulto» según el estado actual. Confirmar ambos cambios en un popover modal anclado al icono, con cancelación mediante botón, Escape o clic fuera.
- Reforzar la condición de bebé con una fila rosa y el estado accesible del icono; al cambiarla, barrer el color de izquierda a derecha durante un segundo, sin animación cuando se solicita movimiento reducido.
- Mantener únicamente la acción de eliminar al final de la fila y centrada verticalmente; el movimiento se realiza desde el tirador izquierdo, sin botón ni columna dedicada. Unificar los botones de eliminación de unidades y personas con estilo discreto y rojo al pasar el cursor; las confirmaciones identifican a la persona o unidad y mantienen la explicación de impacto.
- Crear, editar y eliminar con previsualización de impacto.
- Mostrar email y teléfono con un botón de preferencia integrado en el extremo derecho de cada input: sobre para Email y bocadillo para WhatsApp. El icono añade una marca de confirmación y el input un borde verde sutil cuando ese canal está seleccionado; el rojo se reserva para errores y acciones destructivas. La ayuda aclara que seleccionar una preferencia no envía mensajes. Los botones permiten ambos canales o ninguno y quedan deshabilitados si el contacto correspondiente no es válido. La selección se guarda al pulsar el icono, junto con cualquier cambio del mismo campo; vaciar un contacto elimina su preferencia incompatible al guardarlo.
- Mantener controles táctiles de al menos 44 × 44 px por debajo de 1024 px, salvo el tirador lateral de 24 px de ancho, que conserva soporte de teclado. En escritorio se compactan filas y cabeceras conservando objetivos de al menos 24 px y foco visible.
- Señalar contactos incompatibles con el canal elegido.
- No mezclar el censo con la participación de una edición.

### Edición y sorteo

- Ocultar el editor de reglas y exclusiones; la ayuda explica las reglas predeterminadas sin alterar configuraciones anteriores.
- Mostrar avisos de equilibrio adulto y aportaciones infantiles. La validación completa de contactos y viabilidad ocurre en servidor al generar; el botón habilitado no certifica que exista solución.
- Configurar núcleos, participantes y roles antes del reparto.
- Cada unidad presenta una tabla semántica sencilla con nombre y una columna por opción: Participa, Regala a adultos, Recibe de adultos, Regala a bebés, Email y WhatsApp. Las filas muestran solo casillas con nombre accesible que identifica la opción y la persona, de 26 × 26 px (el doble de la casilla nativa de referencia de 13 px, sin tamaño personalizado previo). La cabecera opaca queda fija dentro de un contenedor con altura máxima de 28 rem y desplazamiento local; en móvil, el desplazamiento horizontal permanece dentro de la unidad.
- Participa, Regala, Recibe y canales se actualizan inmediatamente de forma optimista; un rechazo del servidor restaura el valor anterior y muestra el error. Durante cualquier guardado se bloquean todos los controles de esa unidad, con exclusión síncrona de peticiones solapadas, estado accesible y un velo blanco muy tenue que pulsa recortado al contenedor redondeado. Con movimiento reducido el velo queda estático. Las demás unidades siguen siendo interactivas; no hay bloqueo ni velo global. El foco vuelve al control tras guardar si el navegador lo perdió al deshabilitarlo y no se ha movido a otro elemento.
- Solicitar confirmación al generar, revocar o borrar.
- Mientras cualquier unidad guarda cambios de participantes, «Realizar reparto» queda deshabilitado y pide esperar al guardado. Durante la generación se bloquea la configuración; no se solapan ambas acciones.
- Al desplazar horizontalmente la tabla de una unidad, la columna de nombres permanece fija a la izquierda con fondo opaco. La celda «Nombre» queda fija en ambos ejes, por encima de las filas y del resto de cabeceras; el velo de guardado sigue cubriendo toda la unidad.
- Al alcanzar el inicio o el final del scroll vertical de una tabla, el gesto continúa desplazando la página. Solo se contiene la propagación horizontal.
- En las dos fases de edición, hasta 720 px se elimina el gutter exterior y se aplanan las tarjetas y paneles: sin superficies, radios ni padding anidado. Las tablas ocupan todo el ancho de la pantalla, con desplazamiento local en ambos ejes y sin ensanchar la página; los textos, títulos y acciones mantienen 1 rem lateral. En Participantes se conserva el separador superior de color de cada unidad y el velo de guardado local. En escritorio y en las demás rutas no cambia la composición.
- No mostrar todos los receptores por defecto. Los nombres están precargados y el ojo es solo ocultación visual, no una barrera de seguridad frente al administrador ni una apertura del enlace.
- «Realizar reparto» vive junto a los participantes, no en una tercera fase; no aparece en ediciones archivadas ni con reparto vigente. Tras generar, una lectura actualiza el intento, el estado, los bloqueos y la pestaña Estado del reparto sin recargar el documento. Si falla, la configuración sigue bloqueada y «Actualizar datos (solo lectura)» reintenta únicamente la consulta, nunca la generación. La reversión conserva la actualización en la misma pantalla y vuelve a deshabilitar la segunda pestaña.

### Estado del reparto

- Una fila por encargo: un adulto puede aparecer con «Regalo» y «Regalo para bebé», cada uno con su enlace independiente.
- Tabla semántica con selección de 26 × 26 px, encargo, receptor oculto visualmente con ojo, estados por canal, apertura y copia de respaldo. Cabeceras y nombres tienen fondo opaco: cabeceras fijas arriba, nombres a la izquierda y esquina por encima de ambos. La selección no es fija.
- El contenedor accesible por teclado limita la altura a 28 rem y desplaza ambos ejes localmente. Contiene los gestos horizontales, pero permite que el scroll vertical continúe en la página al llegar al límite. No añade velo global ni inicia envíos al leer o navegar.
- Estado independiente por canal.
- El email pendiente muestra «Pendiente de enviar»; WhatsApp conserva «Pendiente». Los encargos se llaman «Regalo» y, solo para bebés, «Regalo para bebé», también en la revelación y las simulaciones.
- El ojo permanece junto al texto «Oculto» o al nombre revelado. La columna reserva el ancho del nombre más ancho, medido en canvas con la tipografía actual, más el control y su separación; se recalcula al cargar las fuentes, cambiar las entregas o redimensionar el contenedor. No se renderizan nombres ocultos para medirlos. Los nombres completos caben en el scroll horizontal sin cambiar el ancho al mostrarlos u ocultarlos.
- Copia de respaldo sin revelar el receptor.
- Reintento individual y masivo con feedback.
- Acciones explícitas «Enviar pendientes», «Reintentar fallidos» y «Reenviar seleccionados», con confirmación independiente de la generación. No reenviar resultados inciertos sin comprobarlos.
- Diferenciar falta de contacto, pendiente, enviado, entregado y fallido.
- Advertir al abandonar el panel con un envío activo. Si se confirma la salida, detener los lotes aún no publicados y
  cancelar la espera del proveedor; un lote ya publicado puede seguir enviando mensajes en servidor y no se considera
  cancelado. Al volver, no iniciar otra operación de esa edición mientras la petición anterior siga pendiente; después
  exigir «Actualizar estados» antes de enviar. La clave de idempotencia y el cursor del intento se conservan solo en
  memoria para reintentar la misma operación sin inventar otra clave al remontar la isla.
- No reanudar automáticamente al volver. Un fallo de transporte no demuestra ausencia de entrega y el reenvío explícito
  de resultados inciertos sigue requiriendo comprobarlos; la exclusión cliente no sustituye los bloqueos del servidor
  ni coordina otras pestañas o documentos.

### Revelación

- Funcionar correctamente en móvil.
- Mostrar a quién regala solamente después de una interacción clara.
- Explicar enlaces inválidos o sustituidos sin información sensible.
- Evitar cualquier dato del resto de participantes.

## Componentes y estilos

- Astro para contenido estático y estructura.
- Administración y login usan el fondo estático sin descargar Three.js, modelo o textura; la revelación conserva la animación diferida y la alternativa estática accesible.
- React solo para interacción y estado cliente.
- Tailwind CSS 4 mediante el plugin oficial de Vite para Astro.
- shadcn/ui con configuración en `components.json` y componentes generados en `src/components/ui`.
- Wrappers Astro existentes conectados a las variantes del preset para mantener una API estable en las páginas.
- `EditionPhaseTabs` comparte nombre, estado y enlaces de fases entre `EditionWorkspace` y la página de entregas; `EditionWorkspace.css` comparte el tratamiento móvil del detalle.
- CSS junto al componente solo para layout o superficies translúcidas específicas.
- Colores, tipografías, radios, controles e iconos Lucide definidos por el preset.

Antes de crear un componente nuevo se debe comprobar si existe en `src/components/ui` o puede añadirse con el CLI de
shadcn. `Button`, `Card` y `StatusBadge` conservan wrappers Astro para las páginas existentes.

## Ritmo y composición

- `page-shell` controla el ancho máximo y el gutter lateral fluido de las páginas, salvo el detalle de edición hasta 720 px, que deja las tablas de borde a borde.
- `page-stack` separa cabecera de página, acciones y contenido principal; `stack` se reserva para contenido interno.
- Las superficies usan `CardContent` o `--surface-padding`; no se inserta contenido directamente contra el borde de
  una tarjeta, salvo las superficies aplanadas del detalle de edición móvil descritas arriba.
- Los formularios mantienen etiqueta, control, ayuda, acción y feedback en ese orden.
- Las acciones primarias alcanzan al menos 40–44 px de altura y ocupan todo el ancho disponible en móvil cuando
  compiten por espacio.
- Las filas y paneles conservan un padding mínimo de 16 px en móvil y aumentan de forma fluida en escritorio; las tablas del detalle de edición móvil eliminan el padding exterior de sus paneles.
- La navegación móvil se desplaza horizontalmente en una sola línea para evitar saltos de altura impredecibles.
- Los estados asíncronos deshabilitan su acción, exponen feedback textual y usan regiones `aria-live` cuando procede.

## Accesibilidad mínima

- Navegación y formularios completos con teclado.
- `label` asociado a cada campo.
- Estado comunicado mediante texto, no solo color.
- `role="status"` para acciones asíncronas importantes.
- Foco visible.
- Cursor de puntero en enlaces, botones y demás controles accionables; los controles deshabilitados quedan excluidos.
- Contraste suficiente sobre superficies translúcidas.
- Texto alternativo o `aria-label` en botones de icono.
- Respeto por `prefers-reduced-motion` para animaciones.

## Estados obligatorios

Cada bloque que cargue datos reales debe diseñar:

- Cargando.
- Vacío.
- Error recuperable.
- Sin autorización.
- Éxito.
- Acción en curso y prevención de doble envío.

Las mutaciones principales implementan carga, feedback y prevención de doble envío.

## Identidad visual e instalación

- El icono implementado combina una caja de regalo crema con una cinta dorada en forma de interrogación sobre fondo
  rojo. El regalo comunica la celebración y la interrogación representa el carácter anónimo del sorteo.
- `public/favicon.svg` es la fuente vectorial del icono.
- La cabecera reutiliza esa fuente vectorial como marca del producto.
- El layout base publica favicon PNG, `apple-touch-icon` y `site.webmanifest`.
- El fondo 3D reutiliza `present-a-cube.glb` y su textura del Holiday Kit de Kenney bajo licencia CC0; la procedencia
  queda registrada junto al asset.
- El manifest incluye iconos de 192 y 512 píxeles, además de una variante `maskable`, para accesos directos e
  instalación desde navegadores móviles compatibles.
## Navegación administrativa

- `Ediciones`: historial, creación y selección explícita; ocupa la página principal `/`.
- `Familia`: censo permanente, contactos, movimientos y borrado destructivo.
- Dentro de una edición: configuración, reparto, reversión y envíos.

La navegación nunca elige implícitamente “el último sorteo”. `/inicio`, `/ediciones`, `/sorteo` y `/envios` redirigen al listado de ediciones en `/`.

## Estados peligrosos

- «Revertir reparto» abre un modal con «Cancelar» y «Revertir», sin frase escrita ni motivo. Explica que los enlaces anteriores dejarán de funcionar y los participantes volverán a ser editables; no cambia lo ya visto. «Cancelar» recibe el foco inicial y el modal bloquea el cierre mientras procesa. Los errores permiten reintentar dentro del modal; si solo falla la actualización posterior, el reintento es de lectura y no repite la revocación.
- Borrar una persona muestra intentos, asignaciones, logs y aperturas afectados y exige `ELIMINAR PERSONA`.
- Borrar una unidad permite mover integrantes o confirmar `ELIMINAR UNIDAD`.
- Borrar una edición exige confirmar «Eliminar edición», incluso con repartos o mensajes enviados. Conserva familia, participantes y otras ediciones, pero no puede retirar mensajes enviados o en curso ni información ya vista.
- Los entornos no productivos muestran de forma persistente que todos los envíos se redirigen a destinatarios seguros configurados, nunca al administrador ni a los contactos reales guardados.

## Configuración de participantes

Cada edición agrupa a la familia por unidades. El botón «Unidad activa» / «Unidad desactivada» prevalece sobre los controles individuales. Los bebés se marcan únicamente en `/familia` y aparecen como etiqueta no editable: reciben dos regalos, no regalan y no tienen canales seleccionables. Los adultos tienen controles independientes para regalar a adultos, recibir de adultos y regalar a bebés. Se necesitan exactamente dos regaladores infantiles por bebé; cada uno aporta un regalo. Los totales no garantizan la capacidad de los núcleos: cada bebé necesita dos núcleos ajenos distintos. No existen representantes. Email y WhatsApp solo pueden seleccionarse cuando la persona tiene el dato correspondiente válido en la familia; una persona puede permanecer en el censo sin ningún contacto, pero cada regalador necesita un canal automático válido antes de generar.

«Realizar reparto» genera las dos capas juntas y no envía mensajes. El envío se inicia después con confirmación. La tabla distingue encargos adultos e infantiles y añade «Familiar asignado», con nombre precargado y oculto visualmente por defecto. El ojo muestra u oculta cada nombre al instante, sin consultas ni auditoría adicional; no modifica el estado de apertura del enlace.

En envíos, Email y WhatsApp muestran estados independientes. Juan puede seleccionar asignaciones para reenviar y copiar cualquier enlace mediante un icono; la copia es un respaldo y no altera los estados.

La revelación distingue tokens rechazados de fallos temporales. Conserva el token únicamente en memoria después de retirarlo del fragmento y ofrece reintento tanto al preparar como al abrir. Cada petición tiene un timeout de 12 segundos y se cancela al desmontar; no guarda el token en almacenamiento del navegador.

Cada petición pública queda ligada a su token, entrada del historial y ruta original. Cambiar a una entrada sin token
invalida primero la petición anterior, incluso si su transporte responde después de abortar; una respuesta tardía no
puede mostrar el receptor en otra entrada. Las respuestas de creación de edición tampoco navegan ni actualizan la
interfaz después de desmontar su formulario. Esto no revierte una creación que el servidor ya haya aceptado.

El editor de reglas y exclusiones no se muestra en la edición. Las reglas guardadas siguen aplicándose y el endpoint administrativo se conserva. Las ediciones archivadas y con intento vigente muestran los controles de participantes bloqueados. El envío informa progreso por lotes y separa resultados inciertos de errores confirmados.

## Actualización de datos sin recargar la página

La creación inicial de familia obtiene el censo actualizado y muestra el editor en la misma pantalla. La anulación de un reparto consulta la edición, actualiza estado e historial y habilita la configuración de participantes cuando corresponde. Ambas pantallas permiten reintentar solo la lectura si falló después de confirmar la mutación.

El panel de envíos consulta los estados del servidor al terminar cada operación de envío, también cuando hubo errores o lotes parcialmente procesados. Conserva el resumen y las selecciones que sigan existiendo, libera los controles y permite «Actualizar estados» para consultar los estados y aperturas persistidos y comprobar el reparto vigente (`currentDraw`). Esta acción solo lee el servidor: no envía, no reintenta mensajes ni consulta proveedores. Si falla la lectura, bloquea nuevos envíos hasta actualizar los datos; reintentar esa lectura no envía mensajes. Si ya no hay reparto vigente, lo indica y deshabilita envíos. La copia de enlaces permanece como acción independiente.

Estas operaciones no recargan el documento ni reinician la consola. La creación de una edición navega con el router y
el fundido compartido; el login conserva la navegación de documento completo para renovar la sesión SSR.
