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

## Cambios añadidos en esta rama
- Bandeja administrativa integrada en el menú principal: búsqueda, lista de conversaciones, historial, mensajes de texto, lectura, estado abierto/pendiente/cerrado, asignación y handoff.
- Fichas de clientes en la tabla `customers`; el webhook crea o reutiliza el cliente por teléfono y vincula `customer_id` a la conversación.
- Asociación multiempresa explícita mediante `whatsapp_business_accounts`. El webhook ya no escoge la primera organización: rechaza eventos si el número no está asociado.
- Endpoints separados para plantillas aprobadas y mensajes interactivos de tipo button/list. El contenido de plantilla debe coincidir con lo aprobado por Meta.
- Se conservan las tablas PostgreSQL existentes; las tablas y columnas nuevas se agregan con `CREATE TABLE IF NOT EXISTS` y `ADD COLUMN IF NOT EXISTS`.

## Activación segura de la cuenta WhatsApp
1. En Vercel configura los secretos de Meta y conserva `DATABASE_URL`, `DATABASE_URL_POOLED` y `JWT_SECRET` actuales.
2. Obtén de Meta el WABA ID y el Phone Number ID del número comercial.
3. Una vez que el esquema haya sido aplicado por el backend, registra la relación de cuenta. Ejecuta como administrador de base de datos (reemplaza los valores con los reales; no los publiques en GitHub):
   ```sql
   INSERT INTO whatsapp_business_accounts
     (organization_id, waba_id, phone_number_id, display_phone_number)
   VALUES
     ('UUID_REAL_DE_LA_EMPRESA', 'WABA_ID_REAL', 'PHONE_NUMBER_ID_REAL', '+57XXXXXXXXXX');
   ```
   El UUID de empresa corresponde a la fila correcta de `organizations`. No elijas una empresa por orden de creación.
4. Configura en Meta el callback `https://TU_DOMINIO/api/whatsapp/webhook`, el verify token y la suscripción `messages`.
5. Envía un mensaje de prueba desde un teléfono autorizado y verifica que aparezca en la bandeja y se guarde en PostgreSQL.
6. Crea y aprueba plantillas en WhatsApp Manager. En la bandeja usa el nombre exacto y código de idioma exacto. Las plantillas con variables aún requieren pasar sus componentes desde el formulario/API.
7. Para interactive-send, proporciona un objeto Interactive Message válido conforme a Meta (button/list); solo se permite dentro de la ventana de atención abierta.

## Lo que todavía no debe considerarse terminado
- No se ha desplegado ni conectado a la cuenta real de Meta desde este cambio.
- No se ejecutó un build local ni una prueba end-to-end en esta sesión; no hay workflow de GitHub Actions asociado al último commit.
- Descarga de media (media ID -> Graph API -> almacenamiento seguro de objetos), vista previa y controles de archivos siguen pendientes.
- La creación de una orden de servicio desde la conversación todavía requiere endpoint transaccional y formulario de solicitud con equipo, falla, dirección, cita y consentimiento. La relación `related_order_id` ya quedó preparada.
- Las plantillas aún necesitan componentes/variables dinámicos y un catálogo de plantillas aprobadas.
- El envío interactivo tiene endpoint, pero la UI de composición de botones/listas y formularios WhatsApp Flows queda para el siguiente bloque.
- Falta integración de IA real, reglas de negocio, límites de respuestas y auditoría de transferencias.
- Se debe añadir rate limiting, retención de datos, política de privacidad y tests de regresión antes de producción.
