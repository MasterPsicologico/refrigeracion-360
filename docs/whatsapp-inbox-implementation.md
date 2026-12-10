# WhatsApp Inbox + CRM — estado de implementación

Esta rama incorpora la primera experiencia operativa de WhatsApp dentro de Refrigeración 360. La bandeja es una entrada de atención: permite consultar conversaciones, responder dentro de la ventana de servicio, asignar responsable, transferir a atención humana, asociar clientes y crear una orden de servicio desde la conversación.

## Funciones implementadas en código

- Bandeja administrativa con búsqueda, historial, refresco periódico y conteo de mensajes entrantes no leídos.
- Estados de conversación: abierta, pendiente y cerrada.
- Asignación a usuarios activos de la misma organización y marca de transferencia a atención humana.
- Ficha de cliente: crea o actualiza por teléfono dentro de la organización y guarda nombre/dirección.
- Creación de orden desde WhatsApp: crea la orden, permite asignar un técnico activo de la misma organización, guarda los eventos de historial y enlaza la orden con la conversación y el cliente mediante `related_order_id` y `customer_id`. Se bloquea la creación duplicada de una segunda orden vinculada a la misma conversación.
- Mensajes de texto con bloqueo fuera de la ventana de 24 horas.
- Endpoint de plantillas aprobadas con validación inicial de nombre, idioma y componentes.
- Endpoint de mensajes interactivos button/list con validación de límites y ventana de atención.
- Webhook resuelve la organización usando el `phone_number_id` y el WABA ID recibidos en cada evento de Meta; nunca selecciona la primera organización.
- Estados de entrega del webhook se actualizan únicamente dentro de la organización resuelta.
- Las migraciones agregan tablas/columnas de forma aditiva; no ejecutan `DROP`, `TRUNCATE` ni reinicios de datos.

## Límite actual de cuentas WhatsApp

La recepción del webhook ya resuelve distintos números mediante el mapeo `whatsapp_business_accounts`. Sin embargo, los envíos salientes todavía usan una única pareja de secretos globales de Vercel (`WHATSAPP_ACCESS_TOKEN` y `WHATSAPP_PHONE_NUMBER_ID`). Los endpoints comprueban que ese número pertenezca a la organización activa antes de enviar. Esto protege contra envíos cruzados, pero **todavía no es una solución completa de credenciales salientes multiempresa**. Para convertirlo en SaaS multi-tenant habrá que incorporar un almacén de credenciales cifradas o referencias a secretos por organización, con rotación y auditoría; nunca guardar tokens en texto plano ni en GitHub.

## Configuración externa requerida

En Vercel, para el número actual, configura:
- `WHATSAPP_ACCESS_TOKEN`
- `WHATSAPP_PHONE_NUMBER_ID`
- `WHATSAPP_API_VERSION` (formato `vXX.X`)
- `META_APP_SECRET`
- `WHATSAPP_VERIFY_TOKEN`

Conserva las variables PostgreSQL y autenticación actuales: `DATABASE_URL`, `DATABASE_URL_POOLED` y `JWT_SECRET`. No las reemplaces.

En PostgreSQL, después de que el backend haya aplicado el esquema, registra el mapeo real:
```sql
INSERT INTO whatsapp_business_accounts
  (organization_id, waba_id, phone_number_id, display_phone_number)
VALUES
  ('UUID_REAL_DE_LA_EMPRESA', 'WABA_ID_REAL', 'PHONE_NUMBER_ID_REAL', '+57XXXXXXXXXX');
```
El UUID debe corresponder a la empresa correcta de `organizations`. No selecciones la empresa por orden de creación.

En Meta:
1. Configura el callback `https://TU_DOMINIO/api/whatsapp/webhook`.
2. Usa el mismo verify token de Vercel.
3. Suscribe el WABA al campo `messages`.
4. Prueba con un mensaje entrante y verifica que aparezca en la bandeja.
5. Crea y aprueba plantillas en WhatsApp Manager; el nombre y el idioma deben coincidir exactamente.

## Pendiente antes de producción

- No se ha desplegado ni conectado esta rama a la cuenta real de Meta.
- No se ha verificado todavía un build de Vercel ni una prueba end-to-end contra Meta/PostgreSQL.
- La UI permite enviar texto y plantillas básicas; falta catálogo sincronizado de plantillas, formulario de variables y editor visual de botones/listas.
- El endpoint interactivo existe, pero todavía no hay editor visual de mensajes interactivos en la bandeja.
- WhatsApp Flows no está implementado.
- Multimedia: falta descargar media IDs desde Graph API, guardar archivos en almacenamiento de objetos y mostrarlos con permisos/retención.
- Falta mostrar órdenes relacionadas en una ficha de conversación más completa y permitir múltiples órdenes por conversación mediante una tabla de relación, si el flujo del negocio lo requiere.
- Falta catálogo CRM consolidado, búsqueda/duplicados avanzada y timeline unificado cliente-órdenes-mensajes.
- Falta rate limiting, idempotencia adicional, políticas de privacidad/retención, auditoría de acciones y pruebas automatizadas.
- Falta IA con reglas de negocio, consentimiento, límites, registro y escalamiento humano. No activar respuestas autónomas antes de probar esos controles.

## Criterio de seguridad

No compartir tokens, contraseñas, cadenas de conexión ni secretos en conversaciones, issues o commits. Los cambios de esquema son incrementales y deben probarse primero en un entorno con respaldo verificado. No fusionar la rama a `main` hasta completar revisión, build y pruebas de integración.
