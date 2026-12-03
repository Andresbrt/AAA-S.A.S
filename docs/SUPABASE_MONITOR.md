# Monitor de disponibilidad de Supabase

Preparado localmente; no queda activo hasta publicar el workflow en la rama
predeterminada y configurar GitHub Actions. No realiza despliegues ni escrituras.

Cada seis horas (00:23, 06:23, 12:23 y 18:23 UTC), consulta realmente
`public.company_info` en una transacción de solo lectura y descarga hasta 1024
bytes de una imagen pública. No utiliza Spring Boot, Flyway ni el caché del sitio.
Cada comprobación tiene tres intentos. Un fallo termina el workflow con error.
Esto comprueba conectividad y contenido disponible, no el login completo ni la
decodificación de todas las imágenes. No reanuda proyectos pausados.

## Activación

1. Publicar solo estos archivos junto con el despliegue autorizado, o mediante
   un cambio separado revisado. Hay otros cambios pendientes en el repositorio:
   no usar `git add .`. Un push puede activar los despliegues de Render.
2. En GitHub → repositorio → Settings → Secrets and variables → Actions,
   agregar como **Secrets** `MONITOR_DB_HOST`, `MONITOR_DB_USER` y
   `MONITOR_DB_PASSWORD`. Usar los datos del Session Pooler de Supabase, sin
   copiar JDBC ni pegar credenciales en chats. Preferir un usuario dedicado
   con solo CONNECT, USAGE en public y SELECT en company_info; crearlo requiere
   un cambio separado autorizado. El programa fuerza solo lectura incluso si
   las credenciales tienen permisos más amplios.
3. Como **Variables**, agregar `MONITOR_DB_PORT` (normalmente 5432 para Session
   Pooler) y `MONITOR_IMAGE_URL`: URL HTTPS pública de una imagen pequeña y
   estable existente del bucket, sin tokens ni URL firmada. No borrar esa imagen
   sin actualizar la variable. No se necesita SUPABASE_KEY ni JWT_SECRET.
4. GitHub → Settings personales → Notifications → Actions: habilitar email para
   workflows fallidos. Para programaciones, el destinatario depende de quién
   modificó el cron o reactivó el workflow. Verificar correo y suscripción.
5. Actions → Supabase availability → Run workflow. Confirmar ambos OK. Para
   comprobar la alerta, usar temporalmente una ruta de imagen inexistente,
   ejecutar manualmente, verificar el aviso, restaurar la URL y volver a probar.
   Esta prueba no cambia ni elimina archivos en Supabase.

## Límites y mantenimiento

- No garantiza permanencia en Free: Supabase evalúa actividad y puede pausar.
- GitHub puede retrasar ejecuciones. En repositorios públicos desactiva cron
  después de 60 días sin actividad; revisar mensualmente Actions y correos.
- Revisar la cuota de minutos de Actions de la cuenta; no habilitar gastos
  adicionales automáticamente. Cuatro comprobaciones diarias, sin build.
- Un fallo de GitHub o workflow deshabilitado puede impedir también la alerta.
- No evita la suspensión de Render, ni sustituye respaldos.
- Las fotos de respaldo del frontend son un trabajo separado, no incluido aquí.
- Credenciales compartidas previamente siguen pendientes de rotación según
  decisión del propietario. Nunca almacenar secretos en estos archivos.

Fuentes:
- https://supabase.com/docs/guides/platform/free-project-pausing
- https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows
- https://docs.github.com/en/subscriptions-and-notifications/how-tos/managing-github-actions-notifications
