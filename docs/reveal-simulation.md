# Simulación de revelación

Las rutas `/simulacion/adulto` y `/simulacion/bebe` permiten a administradores autorizados previsualizar la experiencia de revelar un regalo. El acceso usa la misma protección de páginas administrativas; usuarios sin sesión vuelven al login con `next` y cuentas no autorizadas reciben 403.

Cada carga de ruta selecciona en servidor una pareja al azar usando únicamente participantes del censo familiar: un adulto regala a otro adulto en la simulación adulta, o a un bebé en la simulación de bebé. La pareja seleccionada es el único dato personal enviado al navegador. Si faltan candidatos, se muestra un error en español en lugar de inventar una asignación.

La presentación comparte el componente visual de `/r`, pero la simulación solo abre localmente el regalo. No resuelve tokens, consulta asignaciones, marca aperturas, registra entregas, envía notificaciones ni cambia datos. La selección se renueva en cada entrada o recarga y las respuestas son privadas y no cacheables.

Los encargos se presentan como «Regalo» y «Regalo para bebé», igual que en la tabla de Estado del reparto y en la
revelación real. Una simulación no comprueba el reparto persistido, la entrega de mensajes ni la validez de enlaces.
Para el flujo real, donde cada encargo tiene su enlace y un adulto puede tener ambos tipos, consultar el
[recorrido completo del reparto](./draw-walkthrough.md).

Las dos simulaciones incluyen un aviso no fijo al final del viewport en páginas cortas, después del contenido en páginas largas, y un enlace de regreso al inicio. Los enlaces administrativos se muestran como “Simular regalo” y “Simular regalo para bebé”; solo aparecen en el pie de página administrativo. `/r` no muestra el pie de página general.

Si no se puede leer el censo, la ruta responde 503 y muestra un mensaje seguro en español, sin incluir detalles de base de datos o datos personales. La incidencia se registra mediante el logger existente sin atributos del censo.
