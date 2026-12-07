# Decisiones

## Confirmadas en el código

| Área | Decisión |
| --- | --- |
| Producto | Amigo Invisible familiar; familia permanente, ediciones e intentos separados. Vocabulario en [CONTEXT.md](../CONTEXT.md). |
| Frontend | Astro SSR y React Islands; shadcn/ui, Base UI y Tailwind CSS 4. |
| Runtime | Node 22.23.4 o un parche compatible de la rama 22; adapter de Vercel. |
| Datos | Supabase Auth y Postgres; Drizzle como autoridad de schema, sin migraciones en build. |
| Auth | Contraseña, allowlist por UUID, fallback solo para filas legacy sin UUID, logout local. |
| Autorización | Una única familia y sus ediciones compartidas por todos los administradores registrados; cuenta verificada en servidor y familia bloqueada antes de sus hijos al escribir. |
| Tokens | Aleatorios; hash para búsqueda y AES-256-GCM para entrega autorizada. Revelación pública sin cuenta. |
| Reparto | Dos repartos atómicos con roles independientes; adultos equilibrados y dos regalos por bebé desde adultos distintos de dos núcleos diferentes, nunca del suyo. Sin representantes ni núcleos ficticios. |
| Consulta administrativa | Receptores precargados en la tabla y ocultos visualmente; ojo local por asignación, sin autorización adicional ni auditoría específica. |
| Regeneración | Revocar primero; un intento vigente, numeración monotónica y secretos nuevos. |
| Entregas | Gmail SMTP y Kapso, reservas atómicas y deduplicación local. SMTP no garantiza deduplicación externa; un resultado incierto exige revisión y reenvío seleccionado explícito. |
| Respaldo | Copiar un enlace se audita y no acredita entrega. |
| Seguridad | SQL preparado para RLS, límites compartidos y auditoría; compatibilidad explícita cuando faltan tablas opcionales. |
| Pruebas | Runner nativo de Node con tsx; integración en PostgreSQL local/CI aislado, sin proveedores reales. |
| Entornos actuales | Desarrollo/Preview requieren proyectos distintos; el código valida el destino y obliga a redirigir notificaciones a destinatarios seguros en todo entorno no productivo. Provisionamiento y variables reales pendientes. |
| Actualización de noviembre | Solo código y SQL versionado; sin exportar datos reales ni aplicar migraciones compartidas. |
| Idioma y Git | UI y docs en español; commits tipados con descripción inglesa en pasado simple. |

## Abiertas

- Expiración automática de enlaces y política de retención de auditoría.
- Provisionamiento y comprobación de proyectos independientes por entorno.
- Framework end-to-end, regresión visual y umbral de cobertura.
- Lint y formato más allá de TypeScript/Astro y `git diff --check`.
- Alcance final del catálogo de componentes.

## ADR

[0002 — Aportaciones infantiles individuales](./adr/0002-aportaciones-infantiles-individuales.md) sustituye a [0001 — Bebés y regalo por unidad](./adr/0001-bebes-y-regalo-por-unidad.md). El modelo actual elimina representantes y separa los roles adultos de las aportaciones infantiles. Las docs temáticas describen el comportamiento actual; los ADR conservan el porqué histórico.
