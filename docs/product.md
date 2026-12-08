# Producto

## Visión

Secret Sánchez elimina la parte incómoda de organizar un Amigo Invisible familiar: reunir participantes, respetar
restricciones entre hogares, hacer un reparto válido y comunicarlo sin que el organizador tenga que revelar el
resultado completo.

El contexto inicial es el Amigo Invisible de Reyes de una familia concreta y el organizador principal es Juan. La
arquitectura admite más grupos y años, pero convertirlo en una plataforma pública multiusuario no forma parte del MVP
actual.

## Usuarios

### Organizador

Juan prepara el evento y necesita:

- Saber qué falta antes de sortear.
- Agrupar a las personas por núcleo familiar.
- Mantener contactos y preferencias de entrega.
- Definir restricciones sin entender el algoritmo.
- Generar un reparto válido con una acción clara.
- Entregar o copiar los enlaces secretos.
- Identificar errores, reintentar fallos confirmados y saber qué enlaces se han abierto, sin reenviar a ciegas resultados inciertos.

### Participante

Cada familiar necesita:

- Recibir un enlace privado por encargo: puede tener uno adulto y otro infantil.
- Entender que no debe compartirlo.
- Descubrir de forma sencilla a quién hace el regalo.
- No crear una cuenta ni iniciar sesión.

## Principios de producto

1. **La sorpresa es prioritaria.** La administración no debe mostrar el reparto completo por defecto.
2. **El siguiente paso debe ser evidente.** El organizador no debería buscar qué queda pendiente.
3. **La familia se modela como vive.** Los núcleos permiten evitar regalos dentro del mismo hogar.
4. **La entrega admite excepciones.** Email y WhatsApp se inician con confirmación explícita; WhatsApp requiere la configuración de Kapso. La copia por Juan es solo un respaldo.
5. **Un error no debe destruir un sorteo válido.** Regenerar, reenviar o corregir contactos requiere políticas
   explícitas.
6. **La privacidad vence a la comodidad.** Los tokens se buscan por hash, se cifran para entrega autorizada y sus secretos permanecen en servidor.

## Alcance del MVP

El MVP queda completo cuando existe un recorrido real y verificable:

1. Un administrador autorizado entra con email y contraseña.
2. Mantiene una familia maestra con núcleos, participantes y contactos.
3. Crea una edición con nombre libre para organizar el sorteo.
4. Activa personas y unidades y configura roles adultos, aportaciones infantiles y canales.
5. Revisa los avisos y espera a que se guarden las casillas. La aplicación valida en servidor que el reparto es viable al solicitar su generación.
6. Genera un intento persistente con ambos repartos, que puede revocar y relanzar. Cada bebé recibe dos regalos de adultos de dos núcleos distintos, nunca del suyo.
7. Confirma el envío: cada regalador recibe su enlace vigente por encargo. Generar el reparto no envía mensajes.
8. El participante abre la revelación sin login.
9. El organizador consulta envíos, fallos y aperturas en Estado del reparto e intentos anulados en Participantes; puede mostrar cada receptor mediante el ojo de la tabla, oculto visualmente por defecto, sin una barrera de seguridad frente al administrador.
10. Cualquier administrador puede eliminar permanentemente cualquier edición desde la papelera de su fila en el historial, tras confirmar las consecuencias.

La edición se organiza en dos fases: **Participantes** y **Estado del reparto**, deshabilitada hasta que existe
un intento vigente. Generar vive en Participantes; enviar es una acción posterior e independiente.
La guía operativa detallada está en [Recorrido completo del reparto](./draw-walkthrough.md) y su versión breve
para administradores está dentro de la app en `/ayuda`.

Los canales se eligen por edición con contactos válidos. El reparto guarda esos datos en snapshots:
cambiar el censo después no corrige los contactos de un intento ya generado. «Actualizar estados» solo consulta
la base de datos, no envía ni consulta proveedores. Copiar un enlace es un respaldo auditado, no una entrega.
Revertir permite corregir y generar enlaces nuevos, sin retirar mensajes ni información ya vista.

El borrado de una edición elimina su configuración, todos sus intentos, asignaciones e historial de envíos e invalida
sus enlaces. No elimina la familia, sus participantes ni otras ediciones. Afecta al espacio compartido de todos los
administradores, conserva la auditoría existente y no permite recuperar la edición desde la app. Los mensajes ya
enviados o en curso y lo que alguien haya visto no pueden retirarse.

## Fuera del alcance actual

- Registro público y autoservicio para cualquier organizador.
- Pagos o planes comerciales.
- Aplicaciones móviles nativas.
- Chat entre participantes.
- Listas de deseos o presupuesto del regalo.
- Emparejamientos entre grupos independientes.
- Automatizaciones complejas de campañas.

Estas ideas pueden evaluarse más adelante, pero no deben retrasar el recorrido principal.

## Conceptos

- **Familia:** censo permanente de núcleos y personas.
- **Edición:** entidad independiente con nombre libre asociada a la familia; no está vinculada a un año ni a un tipo.
- **Núcleo:** hogar o unidad familiar usada como restricción.
- **Participante:** persona que puede regalar, recibir o ambas cosas.
- **Bebé:** participante que recibe dos regalos de dos núcleos distintos y ajenos al suyo, no regala y no tiene contacto propio.
- **Regalador infantil:** adulto que aporta un regalo a un bebé, independientemente de su rol en el reparto adulto.
- **Intento de sorteo:** ejecución concreta, vigente o revocada, que contiene snapshots y asignaciones.
- **Asignación:** relación privada entre quien regala y quien recibe.
- **Enlace de revelación:** URL con un token secreto de una asignación.
- **Copia de respaldo:** el organizador obtiene y comparte un enlace fuera de la aplicación sin alterar su estado de entrega.
