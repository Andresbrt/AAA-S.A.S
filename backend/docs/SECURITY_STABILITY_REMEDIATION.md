# Remediación de seguridad y estabilidad — 30 de noviembre de 2026

## Alcance y continuidad

Se retomó el árbol de trabajo existente sin descartar los cambios de los agentes anteriores. Se conservaron la calculadora, los ajustes de distancia al mar, el soporte SVG y la sesión BFF. El texto de traspaso describía M1/M3 avanzados y M2/M4/M5 pendientes; PROJECT.md todavía documentaba únicamente la calculadora.

## Implementación

- **M1, revalidado:** producción sin secretos de ejemplo, Turnstile sin bypass, cambio de contraseña autenticado, límite BCrypt de 72 bytes UTF-8, revocación mediante tokenVersion y migración V27, resolución de IP detrás de proxies configurados, límites acotados y respuesta 404. Las pruebas existentes incluyen NBSP, UTF-8, cabeceras IP y eliminación del usuario durante autenticación.
- **M2, implementado:** validación de tamaño positivo y firma de contenido; SVG procesado con parser XML sin DTD/entidades externas, lista de elementos/atributos permitidos, sin scripts, eventos, animaciones, estilos arbitrarios ni referencias externas. PDF y SVG pasan por multipart. Los SVG con estilos CSS complejos pueden requerir convertir estilos a atributos antes de subirlos.
- **Subida directa:** URL firmada de almacenamiento hacia bucket temporal privado, identificador opaco de autorización persistido en `media_upload_intents` (V28), vencimiento de 15 minutos y consumo con bloqueo de fila. El servidor verifica entidad, tipo, tamaño y bytes almacenados; ignora la URL enviada por el cliente y publica en una clave nueva que no puede reescribirse con la URL temporal. El comprobante es un UUID respaldado por base de datos, no un JWT.
- **Transacciones de medios:** multipart usa TransactionTemplate para evitar el problema de autoinvocación de `@Transactional`; eliminación de objetos anteriores e invalidación de caché ocurren después del commit, y rollback limpia el objeto nuevo. Fallos de limpieza se registran para revisión.
- **M3, revalidado y ajustado:** cookies HttpOnly, CSRF, MFA, refresh concurrente y logout; el proxy limita la lectura del cuerpo incrementalmente. El cierre de sesión muestra un error si la petición BFF falla. La ventana promocional espera la decisión de cookies.
- **M4, implementado:** contrato de Turnstile en leads, lectura de Problem Details, validación básica de respuestas públicas, codificación de parámetros, inventario completo paginado sin caché persistente ni resultados parciales silenciosos. Imágenes de proyectos con respaldo local; galería con nombres accesibles, controles visibles al enfocar, pausa y respeto por movimiento reducido.

## Verificación local

- Backend: `./mvnw test -q`: **141 pruebas, 0 fallos, 0 errores, 21 omitidas**; 120 ejecutadas satisfactoriamente.
- Contratos API y sesión: `node --test e2e/*.test.mjs`: **12/12**.
- TypeScript: `npx tsc --noEmit`, sin errores.
- ESLint: **0 errores, 74 advertencias** (deuda existente; no se realizó una limpieza masiva).
- Compilación Next.js: `npm run build` satisfactoria con fuentes reales. Para verificar GA4 se generó además una compilación local con `NEXT_PUBLIC_GA_MEASUREMENT_ID=G-TESTM3`; este ID es solo para pruebas.
- Página real: `remediation-live.spec.ts`, **1/1**, con calculadora, galería y errores de imagen. No sustituye las pruebas de backend/storage reales.
- Suites heredadas de calculadora: emplean HTML simulado o lógica duplicada; sus resultados no constituyen prueba integral del componente real.
- Se corrigió el servidor simulado de la suite M3: la simulación de expiración revocaba también los tokens nuevos y producía un fallo artificial en refresh.

## Configuración y verificaciones externas pendientes

1. Ejecutar nuevamente las pruebas con Docker disponible. Las 21 pruebas Testcontainers se omiten en este equipo: no se certifica aquí la integración con PostgreSQL ni la aplicación real de V27/V28.
2. La subida directa queda **deshabilitada por defecto** (`STORAGE_DIRECT_UPLOAD_ENABLED=false`); el cliente usa multipart. Para activarla, crear/verificar un bucket **privado**, sin lectura pública ni escritura anónima, configurar CORS del proveedor y `STORAGE_STAGING_BUCKET` (por defecto `<bucket-publico>-pending`), y entonces habilitar `STORAGE_DIRECT_UPLOAD_ENABLED=true`.
3. Configurar limpieza periódica del prefijo temporal y de comprobantes expirados. Retener al menos 24 horas antes de limpiar objetos abandonados, porque la vigencia efectiva de una URL firmada depende del proveedor. Los comprobantes dejan de autorizar confirmaciones a los 15 minutos. La eliminación de objetos tras el commit es best effort; revisar el registro si falla.
4. Verificar una subida, confirmación, replay rechazado y reemplazo real en Supabase/S3 antes de activar subida directa en producción. No se utilizaron credenciales productivas ni se modificaron buckets remotos.
5. El BFF conserva una caché de coordinación de refresh en memoria por proceso. Una instalación con varias instancias necesita coordinación compartida o una estrategia de rotación compatible antes de escalar horizontalmente.
6. Los límites y firmas de contenido no equivalen a análisis antivirus. La CSP heredada conserva `unsafe-inline` para scripts; no se declara una política de nonces completa.
7. Publicar con las variables productivas requeridas por ProductionSecurityValidator, el origen/API correctos y un ID GA4 real si se habilita analítica. Recompilar sin el ID de pruebas.

No se realizó despliegue, commit, push ni cambio de secretos. Los cambios permanecen disponibles para revisión en el repositorio.
