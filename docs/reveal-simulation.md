# Simulación de revelación

Las rutas `/simulacion/adulto` y `/simulacion/bebe` permiten a administradores autorizados previsualizar la experiencia de revelar un regalo. El acceso usa la misma protección de páginas administrativas; usuarios sin sesión vuelven al login con `next` y cuentas no autorizadas reciben 403.

Cada carga de ruta selecciona en servidor una pareja al azar usando únicamente participantes del censo familiar: un adulto regala a otro adulto en la simulación adulta, o a un bebé en la simulación de bebé. La pareja seleccionada es el único dato personal enviado al navegador. Si faltan candidatos, se muestra un error en español en lugar de inventar una asignación.

La simulación infantil muestra «Nombre - Regalo 1» o «Nombre - Regalo 2», con el número elegido al azar en cada carga y revelado junto al nombre. Es solo una vista previa: no consulta ni modifica la numeración estable de los encargos reales. La simulación adulta conserva el nombre sin sufijo.

La presentación comparte el componente visual de `/r`, incluida la escena 3D existente de la caja de regalo. La entrada muestra primero una pantalla blanca vacía mientras se preparan datos, documento, fuentes y escena; la espera está acotada y un icono pulsable sustituye la escena si WebGL, el modelo o el contexto gráfico fallan. Después entran la tarjeta y, tras una pausa, el texto con la caja mediante escalas elásticas. Los mensajes de error usan una entrada breve. El movimiento reducido omite las pausas y escalas. El texto no se puede seleccionar ni copiar mediante el navegador. La caja rota en el sitio y la instrucción visible es «Toca el regalo para revelar su nombre»; se puede activar por tacto, Enter o Espacio. La activación hace girar y desacelerar la caja, la hace saltar y abre su tapa. El receptor aparece solo cuando terminan tanto la apertura de escena como la apertura local; si la API se demora, la tapa permanece abierta. Después el nombre emerge desde la boca proyectada de la escena 3D y viaja hasta su posición final mientras la caja crece y se desvanece, y el texto se centra durante el mismo segundo. El confeti empieza tras la apertura y la confirmación de API. El movimiento reducido omite la animación y los efectos decorativos. Esta experiencia está preparada para pantallas móviles, pero todavía no se ha validado en dispositivos físicos iOS/Android. La simulación abre solo localmente. No resuelve tokens, consulta asignaciones, marca aperturas, registra entregas, envía notificaciones ni cambia datos. La selección se renueva en cada entrada o recarga y las respuestas son privadas y no cacheables.

La escena reutiliza el modelo 3D de regalo ya presente en el fondo de la aplicación; no añade recursos ni dependencias. Se carga solo en el navegador y su error conserva una alternativa accesible. La procedencia CC0 del modelo se mantiene junto al recurso original. Se respeta la preferencia de movimiento reducido.

Durante un segundo la caja aplica un zoom acelerado de escala 1 a 16 y opacidad hasta 0, al mismo tiempo que cambia el texto y se centra. El nombre emerge enmascarado desde la proyección de la boca del modelo y termina en la posición tipográfica medida; el desbordamiento decorativo queda recortado al contenedor.

El encuadre inicial acerca el regalo en una zona 4:3 y mantiene el conjunto centrado. Tras revelar, el saludo muestra el nombre de quien regala seguido de coma, sin «Hola».

La simulación no comprueba el reparto persistido, la entrega de mensajes ni la validez de enlaces.
Para el flujo real, donde cada encargo tiene su enlace y un adulto puede tener ambos tipos, consultar el
[recorrido completo del reparto](./draw-walkthrough.md).

La presentación y el nombre completo se centran juntos en la primera pantalla, adaptándose a la altura y anchura disponibles. El texto y el nombre sustituyen el contenido de apertura sin salto de posición. El aviso no fijo y el enlace de regreso aparecen después de esa primera pantalla; se alcanzan desplazando la página, no un panel interno. Los enlaces administrativos se muestran como “Simular regalo” y “Simular regalo para bebé”; solo aparecen en el pie de página administrativo. `/r` no muestra el pie de página general.

Si no se puede leer el censo, la ruta responde 503 y muestra un mensaje seguro en español, sin incluir detalles de base de datos o datos personales. La incidencia se registra mediante el logger existente sin atributos del censo.
