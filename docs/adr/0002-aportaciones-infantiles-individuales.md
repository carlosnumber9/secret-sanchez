# 0002 — Aportaciones infantiles individuales

- Estado: Aceptada
- Fecha: 2026-12-07
- Sustituye: [0001 — Bebés y regalo por unidad](./0001-bebes-y-regalo-por-unidad.md)

## Contexto

Seis bebés deben recibir dos regalos cada uno, aportados por doce adultos distintos. El límite de un regalo por núcleo obliga a crear ediciones artificiales y no representa quién asume realmente cada encargo. Separar temporalmente una persona de su núcleo para añadir una aportación tampoco debe permitirle regalar a un bebé de su propio hogar.

## Decisión

Cada edición contiene un reparto adulto y otro infantil, con roles independientes y generación atómica. Cada adulto seleccionado aporta un solo regalo infantil. Cada bebé recibe dos regalos de adultos de dos núcleos diferentes, ambos ajenos al suyo. La pertenencia familiar se mantiene única; no hay representantes ni regaladores colectivos.

El envío es una acción posterior confirmada. El administrador puede consultar receptores mediante un ojo local en la tabla: los nombres se precargan y solo se ocultan visualmente. No se incorpora una autorización adicional ni auditoría para esa consulta. La revelación pública mantiene sus tokens.

## Alternativas

- Dos rondas dentro de una edición: conserva una separación operativa que no hace falta para asegurar doce regaladores distintos.
- Cupos de regalo por núcleo: añade configuración y no identifica por sí misma a los responsables individuales.
- Compatibilidad histórica con representantes: se descarta expresamente por no haber uso relevante que conservar de ese concepto.

## Consecuencias

Los encargos se clasifican como adultos o infantiles y siempre pertenecen a personas. Un adulto puede recibir un encargo de cada clase, sin mezclar los roles. La migración elimina las estructuras de representantes y los intentos incompatibles con el modelo nuevo, con sus enlaces y logs dependientes; conserva el censo y las ediciones. No se relajan automáticamente las restricciones si una selección no admite solución.
