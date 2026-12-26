# Integración WhatsApp Cloud API — Refrigeración 360

## Estado

Esta rama incorpora la base de servidor para recibir webhooks verificados de Meta, persistir conversaciones/mensajes en PostgreSQL y enviar mensajes de texto desde una sesión administrativa. No activa respuestas automáticas con IA ni cambia la interfaz principal.

## Requisitos externos

1. Crear/usar un portafolio comercial de Meta.
2. Crear una aplicación de tipo Business y añadir el producto WhatsApp.
3. Crear o seleccionar una cuenta de WhatsApp Business (WABA).
4. Registrar el número comercial nuevo y completar su verificación por SMS o llamada.
5. Generar un token de acceso de sistema para la aplicación y conceder los permisos requeridos por WhatsApp Business Platform.
6. Configurar un método de pago en Meta si corresponde a la cuenta y al volumen de mensajes.

No se deben guardar tokens, secretos ni códigos de verificación en GitHub ni compartirlos por chat.

## Variables de entorno de Vercel

Configurar en el proyecto de Vercel (Development/Preview/Production según corresponda):

- `WHATSAPP_ACCESS_TOKEN`: token de acceso de Meta con permisos de mensajería.
- `WHATSAPP_PHONE_NUMBER_ID`: ID del número de teléfono que entrega Meta; no es el número visible.
- `WHATSAPP_API_VERSION`: versión Graph API vigente que muestra la documentación de Meta, con formato `vNN.N`.
- `META_APP_SECRET`: secreto de la aplicación de Meta; se usa para validar `X-Hub-Signature-256`.
- `WHATSAPP_VERIFY_TOKEN`: cadena aleatoria creada por el administrador para verificar el webhook. No es el token de acceso.

Mantener también las variables existentes de la aplicación, especialmente `DATABASE_URL` o `DATABASE_URL_POOLED` y `JWT_SECRET`.

## Webhook en Meta

Después de desplegar esta rama:

- URL de callback: `https://TU-DOMINIO/api/whatsapp/webhook`
- Verify token: el valor exacto de `WHATSAPP_VERIFY_TOKEN`
- Suscribirse al campo `messages` del objeto WhatsApp Business Account.
- Confirmar que el número que envía los eventos corresponde a `WHATSAPP_PHONE_NUMBER_ID`.

El endpoint GET realiza el desafío de verificación. El POST valida la firma HMAC SHA-256 antes de guardar eventos. Los mensajes entrantes se guardan en `whatsapp_messages`; las conversaciones en `whatsapp_conversations`. Los estados sent/delivered/read/failed actualizan el mensaje correspondiente.

## Endpoints incluidos

- `GET /api/whatsapp/webhook`: verificación del callback de Meta.
- `POST /api/whatsapp/webhook`: recepción de mensajes y estados, con validación de firma.
- `POST /api/whatsapp/send`: envío de texto autenticado para owner/admin.

El envío de texto libre se bloquea si no existe un mensaje entrante del cliente en las últimas 24 horas. Fuera de esa ventana habrá que implementar y utilizar plantillas aprobadas por Meta. Los envíos deben respetar el consentimiento del cliente y las políticas de WhatsApp.

## Pendiente antes de producción

- Configurar las variables secretas en Vercel.
- Completar la configuración de Meta y probar el webhook con el número de prueba.
- Añadir la bandeja de conversaciones al panel administrativo.
- Añadir plantillas aprobadas y manejo de multimedia.
- Conectar el proveedor de IA y definir reglas de atención, confirmación y transferencia a una persona.
- Ejecutar pruebas de extremo a extremo antes de activar respuestas automáticas.

La IA no debe inventar precios, prometer diagnósticos ni cambiar estados de órdenes sin autorización. Las respuestas y pedidos deberán apoyarse en los datos reales de PostgreSQL.
