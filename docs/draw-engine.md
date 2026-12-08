# Motor de sorteo

## Dos capas del reparto

El intento se genera de forma transaccional con dos repartos de roles independientes. «Realizar reparto» guarda ambos o ninguno y nunca envía mensajes. Puede haber ediciones solo adultas, solo infantiles o mixtas.

### Adultos

- Solo entran adultos activos.
- El número de adultos regaladores debe coincidir con el de receptores.
- Cada regalador y receptor aparece una sola vez.
- Se evita autoasignación siempre; misma unidad cuando su regla está activa y pares dirigidos excluidos.
- Se utiliza emparejamiento bipartito por caminos aumentantes con candidatos barajados mediante `crypto.randomInt`.

### Bebés

- Cada bebé activo recibe exactamente dos regalos y nunca regala.
- Cada adulto seleccionado como regalador infantil aporta exactamente un regalo; su rol adulto es independiente.
- Hacen falta exactamente dos adultos distintos por bebé: seis bebés requieren doce adultos.
- Los dos regaladores de un bebé pertenecen a núcleos diferentes y ninguno pertenece al del bebé.
- Un núcleo puede aportar varios adultos. No se crean núcleos artificiales ni se cambia la pertenencia familiar para aumentar sus aportaciones.
- El motor busca una solución completa; no relaja reglas ni guarda resultados parciales si la selección es incompatible.

El tamaño depende de los roles y personas habilitados de cada edición, sin un censo familiar codificado en el motor.

La igualdad de aportaciones no garantiza viabilidad. El flujo infantil limita cada arista núcleo→bebé a uno,
excluye el núcleo propio y exige capacidad dos por bebé. Un núcleo no puede aportar más regalos que bebés ajenos
disponibles y las capacidades deben encajar globalmente. No se relajan reglas ni se inventan núcleos para completar el total.

## Validación previa

Antes de crear el intento se validan roles, igualdad adulta, número de aportaciones infantiles, canales, contactos y viabilidad de ambas capas. Los adultos que regalan en cualquiera de los dos repartos necesitan un canal automático porque son quienes reciben enlaces. Un adulto puede participar únicamente en el reparto infantil.

Estos controles completos ocurren en servidor al generar; la UI muestra avisos de roles y bloquea la generación
durante guardados, pero no certifica la viabilidad por tener el botón habilitado. WhatsApp exige la configuración
completa de Kapso y destinatario seguro fuera de Production; su activación operativa requiere plantilla aprobada y webhook.

## Persistencia

1. Se bloquea primero la familia y después la edición y se rechaza otro intento vigente.
2. Se generan ambas capas en memoria.
3. Se crean snapshots personales en `draw_participants` con contactos, canales, pertenencia familiar y roles congelados.
4. Cada asignación recibe hash y ciphertext AES-256-GCM del token.
5. Se confirma el intento y la edición en una transacción.

Cada encargo tiene su propio enlace; un adulto que regala a adultos y a bebés tiene dos asignaciones, no un enlace
único para ambos. Los snapshots conservan los contactos y canales de ese momento, aunque después se modifique Familia.
Para el recorrido de preparación y entrega, ver [Recorrido completo del reparto](./draw-walkthrough.md).

El panel administrativo carga el nombre receptor y el tipo de encargo junto con la tabla. La columna «Familiar asignado» oculta cada nombre visualmente por defecto; un botón de ojo permite mostrarlo y ocultarlo localmente, sin petición adicional ni auditoría específica. No es una barrera de seguridad frente al administrador. Consultarlo no marca el enlace como abierto. Las APIs públicas siguen requiriendo un token de un intento no revocado.

## Revocación

«Revertir reparto» pide confirmación en un modal, sin escribir una frase ni indicar un motivo. Conserva el intento y su historial, invalida sus tokens y desbloquea la edición. El siguiente intento usa un número y secretos nuevos. La información ya revelada no puede deshacerse. La UI envía internamente la confirmación `ANULAR REPARTO` que sigue exigiendo la API.

## Pruebas

Las pruebas repiten las invariantes adultas e infantiles, incluida la selección de doce adultos para seis bebés, la diversidad de núcleos por receptor y el rechazo de selecciones incompatibles aunque el número de adultos sea suficiente.

El validador comprueba la cobertura exacta y única de regaladores y receptores de forma independiente del generador, y rechaza identidades duplicadas en la entrada.

## Exclusión mutua

La configuración, generación y revocación bloquean primero la familia y después la edición, dentro de la misma transacción que comprueba y modifica el estado. Las ediciones archivadas no son editables. Los conflictos de unicidad se traducen a `409` sin exponer mensajes SQL.

La búsqueda tiene coste polinómico `O(V·E)` y se limita a 500 nodos por lado. Los candidatos y las exclusiones se preparan una vez; no se enumeran permutaciones completas. El barajado conserva aleatoriedad, sin declarar muestreo uniforme de todos los repartos posibles. La clave de cifrado se valida una vez por generación.

## Edición de reglas

El editor está oculto en la interfaz para simplificar el uso. Las nuevas ediciones activan `NO_SAME_ISLAND` automáticamente; las anteriores conservan sus reglas y exclusiones. `/ayuda` explica este comportamiento. El endpoint descrito a continuación se conserva, sin controles de edición visibles.

El endpoint administrativo permite activar `NO_SAME_ISLAND` y añadir o quitar hasta 500 exclusiones dirigidas entre adultos de esa edición. Se guardan juntas mediante `PUT /api/admin/editions/:id/rules`, con autorización de administrador registrado y los mismos bloqueos de familia/edición que la generación. Los pares idénticos, repetidos, ajenos o de bebés se rechazan. El contador interno de intentos no se expone ni se modifica. Las ediciones archivadas o con reparto vigente son inmutables. Cambiar roles puede dejar una exclusión temporalmente sin efecto; no altera las asignaciones ya generadas.
