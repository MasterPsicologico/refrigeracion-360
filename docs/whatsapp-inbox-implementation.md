# Bandeja de WhatsApp — implementación inicial

Esta rama incorpora una bandeja de conversaciones para el equipo administrativo de Refrigeración 360, con actualización periódica, búsqueda, lectura de historial, marcado de mensajes como leídos, envío de texto dentro de la ventana de 24 horas, transferencia humana, estado y asignación de responsable.

## Requisitos de Meta aún externos
- Configurar WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_API_VERSION, META_APP_SECRET y WHATSAPP_VERIFY_TOKEN en Vercel.
- Suscribir la aplicación al webhook de WhatsApp Business Account y al campo messages.
- Para plantillas: usar nombre, idioma, componentes y variables que coincidan exactamente con una plantilla aprobada en WhatsApp Manager.
- No habilitar IA autónoma hasta definir política de consentimiento, límites, escalamiento y pruebas.

## Limitaciones conocidas de esta entrega
- La creación de órdenes desde la conversación está señalada en la interfaz, pero requiere endpoint transaccional CRM/órdenes y un catálogo de clientes consolidado.
- Los mensajes multimedia se conservan en el payload recibido; aún falta descargar el media ID desde Graph API, almacenar el archivo en almacenamiento de objetos y mostrarlo.
- El webhook debe asociar phone_number_id/WABA a una organización. No debe seleccionar la primera organización.
