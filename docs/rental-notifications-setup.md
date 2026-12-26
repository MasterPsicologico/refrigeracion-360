# Configuración de notificaciones de alquiler

Esta implementación usa eventos de PostgreSQL para generar avisos de alquiler, Web Push para dispositivos y WhatsApp Cloud API para los contactos que hayan autorizado recibir mensajes. Los recordatorios de recogida se programan como tareas individuales; no se consulta periódicamente toda la tabla de alquileres.

## Variables de entorno de Vercel

Configura estas variables en el proyecto y en el entorno Preview que utiliza esta rama de pruebas:

### Web Push
- `VAPID_PUBLIC_KEY`: clave pública VAPID.
- `VAPID_PRIVATE_KEY`: clave privada VAPID (mantener secreta).
- `VAPID_SUBJECT`: URI de contacto válida, por ejemplo `mailto:tu-correo-de-soporte`.

Genera el par con `npx web-push generate-vapid-keys`. Copia la clave pública y la privada directamente a las variables de entorno de Vercel; no las publiques en el repositorio ni en el chat.

### WhatsApp Cloud API / Meta
- `WHATSAPP_ACCESS_TOKEN`: token de acceso de Meta.
- `WHATSAPP_API_VERSION`: versión de Graph API activa para la aplicación.
- `WHATSAPP_TEMPLATE_RENTAL_UPDATE`: nombre de una plantilla de actualización de alquiler aprobada por Meta, con tres variables de cuerpo en este orden: nombre del cliente, estado/evento y resumen.
- `WHATSAPP_TEMPLATE_LANGUAGE`: opcional; por defecto `es_CO`.

La organización debe tener un número activo en `whatsapp_business_accounts`. Dentro de la ventana de atención de 24 horas se envía texto; fuera de ella se usa la plantilla aprobada. No se envían avisos a contactos sin consentimiento.

### Recordatorios individuales de recogida
- `QSTASH_TOKEN`: token de QStash.
- `RENTAL_JOBS_SECRET`: secreto aleatorio propio para autenticar el callback.
- `APP_BASE_URL`: URL HTTPS del despliegue Preview/producción que recibirá el callback. Si no se define, se intenta usar `VERCEL_URL`.

QStash recibe dos mensajes por alquiler cuando se confirma la entrega: uno para 15 minutos antes de la recogida y otro para la hora prevista. Si se cambia la duración o la hora, se cancelan los mensajes anteriores y se publican los nuevos. Al recoger o cancelar, se cancelan los recordatorios pendientes.

## Preparación de contactos y prueba

1. Cada trabajador, administrador y propietario inicia sesión en la aplicación y abre **Alquileres → Notificaciones y contactos**.
2. Cada persona registra su propio número en formato internacional E.164 (por ejemplo, con `+57`) y activa el consentimiento de WhatsApp si desea recibir esos mensajes.
3. En cada dispositivo, pulsa **Activar este dispositivo**, concede el permiso del navegador y después pulsa **Enviar prueba**.
4. Para probar WhatsApp, primero envía un mensaje desde ese número al WhatsApp Business de la organización; después pulsa **Probar WhatsApp** dentro de la ventana de 24 horas.
5. Al crear un alquiler, introduce el teléfono del cliente en formato internacional y marca la casilla de consentimiento solo si el cliente lo autorizó.
6. Prueba el recorrido: pedido creado, aceptación, salida, llegada, entrega, recordatorio de 15 minutos, hora de recogida y recogida completada.

## Verificación

- La suscripción push se guarda por usuario, empresa y dispositivo.
- Las preferencias se guardan por usuario y empresa, con interruptores por canal y evento.
- Los eventos de alquiler se guardan primero en la transacción y el trigger crea avisos idempotentes en la cola.
- El envío de WhatsApp y Push se intenta al terminar la operación que generó el evento.
- Los recordatorios de recogida se ejecutan por callback programado individual; no se añade un cron que escanee alquileres cada pocos minutos.

Meta puede rechazar una plantilla si su nombre, idioma o número/orden de variables no coincide exactamente con la plantilla aprobada en la cuenta. Las claves de VAPID, el token de Meta y el token de QStash deben configurarse en Vercel antes de probar entregas reales.
