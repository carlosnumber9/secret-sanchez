# 0001 — Bebés y regalo por unidad

- Estado: Sustituida por [0002 — Aportaciones infantiles individuales](./0002-aportaciones-infantiles-individuales.md)
- Fecha: 2026-08-04
- Responsables: Juan y Carlos

## Contexto

Los bebés reciben regalo, pero no pueden participar como regaladores ni recibir un enlace directamente. Históricamente una unidad familiar completa se encarga de cada bebé.

## Decisión

`is_baby` pertenece al censo familiar y se copia a las ediciones y snapshots. Los adultos mantienen un reparto personal equilibrado. Cada bebé activo recibe una segunda asignación cuyo regalador es una unidad distinta de la propia y no repetida. Un representante adulto por unidad recibe el enlace. Email y WhatsApp son los únicos canales automáticos; la copia por Juan es un respaldo auditado.

## Alternativas

- Asignar el bebé a un adulto concreto: no representa la costumbre familiar.
- Incluir bebés como receptores del reparto personal: rompe la igualdad entre regaladores y receptores adultos.
- Tratar la copia como canal manual: confunde acceso administrativo con entrega confirmada.

## Consecuencias

Las asignaciones admiten regalador personal o unidad, se añaden snapshots de unidades y el sorteo ejecuta dos emparejamientos. Juan puede recuperar enlaces, por lo que existe confianza administrativa y auditoría operativa, no secreto criptográfico frente al organizador.
