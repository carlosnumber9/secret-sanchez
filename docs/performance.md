# Rendimiento de peticiones

## Alcance

La auditoría inicial midió lecturas en Production, no mutaciones. Los cambios siguientes no tienen todavía una medición comparativa desplegada. No se han cambiado regiones, credenciales ni schema remoto.

## Optimizaciones implementadas

- Autorización común: lecturas con claims verificados y JWKS reutilizable; mutaciones con validación remota. Se conserva la consulta de administrador por petición y se documenta la ventana de revocación del JWT.
