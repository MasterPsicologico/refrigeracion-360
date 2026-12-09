# Sistema multiempresa y asistente de WhatsApp

## Qué está implementado en esta rama

- Un panel central con una sección de Negocios.
- Creación y edición básica de perfiles de negocio, descripción, saludo, respuesta de respaldo y palabras clave.
- Catálogos de servicios independientes, con precio opcional y controles para editar o desactivar servicios.
- Carga desde el navegador y extracción de texto de PDF (no escaneado), DOCX, XLSX, XLS, CSV, TXT y Markdown.
- Almacenamiento del texto extraído vinculado al negocio seleccionado. Los documentos se pueden archivar.
- Enrutador de conversaciones para un único número de WhatsApp: contexto persistente por conversación, coincidencia por nombre/sector/palabras clave, menú numerado cuando no hay coincidencia y selección por número.
- Bandeja de WhatsApp en el panel para revisar conversaciones, asignar negocio, solicitar intervención humana y enviar respuestas manuales.
- Motor de respuestas con contexto limitado al negocio, catálogo de servicios y documentos relevantes.
- La IA solo se activa cuando se configuran sus credenciales. Si la información no basta, devuelve el mensaje de respaldo y marca la conversación para atención humana.

## Arquitectura

Una organización administradora puede gestionar múltiples perfiles en `business_profiles`. Cada perfil tiene sus propios `business_services` y `business_knowledge`. Las conversaciones del único número compartido guardan `business_id`, estado de clasificación y posibles negocios candidatos.

La separación se aplica en las consultas de administración y en la recuperación de conocimiento: el asistente recibe únicamente servicios y documentos del negocio asignado a esa conversación.

## Variables de entorno

Además de las variables de Meta documentadas en `whatsapp-cloud-api.md`, la respuesta automática requiere:

- `AI_API_KEY`: clave del proveedor de IA compatible con la API Chat Completions.
- `AI_MODEL`: identificador exacto del modelo habilitado en ese proveedor.
- `AI_API_BASE_URL`: opcional; URL base del proveedor compatible con OpenAI. Si se omite, usa `https://api.openai.com/v1`.

La integración usa `/chat/completions` y solicita JSON estructurado. Hay que validar compatibilidad con el proveedor/modelo elegido antes de activar la respuesta automática.

## Límites conocidos

- La configuración actual del webhook usa un solo `WHATSAPP_PHONE_NUMBER_ID` y selecciona la primera organización registrada. Esta rama sirve para el despliegue inicial de un operador que administra varios negocios desde un único número; para vender la plataforma a múltiples organizaciones independientes habrá que añadir una tabla de canales/números por organización y resolver cada webhook mediante su Phone Number ID.
- Los PDF escaneados como imágenes no se procesan con OCR todavía.
- Excel no se procesa directamente en esta fase; exporta hojas XLS/XLSX a CSV antes de cargarlas.
- Los formatos antiguos DOC no están soportados; convertir a DOCX o PDF.
- La extracción se ejecuta en el navegador; límite 12 MB por archivo, 80 páginas PDF y 200.000 caracteres extraídos.
- La búsqueda documental es textual y por coincidencia de términos, no vectorial/semántica avanzada.
- No se ejecutan reservas, cobros, compras ni cambios de órdenes automáticamente.
- La bandeja muestra texto; multimedia se registra pero aún no se descarga ni visualiza.
- La respuesta automática se ejecuta dentro del webhook y necesita probar latencia, reintentos y límites de tiempo antes de producción.
- El proveedor de IA y Meta no están configurados en este repositorio; la presencia de código no significa que el servicio esté conectado.

## Pruebas necesarias antes de producción

1. Ejecutar `npm install` y `npm run build`.
2. Probar migración sobre una base de datos de pruebas y validar que las tablas existentes no se alteran destructivamente.
3. Probar aislamiento entre negocios: documento/precio de A nunca debe aparecer al responder desde B.
4. Probar enrutamiento con saludo, nombre de negocio, palabras clave, menú, selección numérica, cambio de negocio y mensajes ambiguos.
5. Probar firma inválida, duplicados, estados de entrega, ventana de 24 horas y errores del proveedor.
6. Probar subida de PDF/DOCX y archivos límite.
7. Conectar un número de prueba de Meta y un modelo de IA antes de activar el número real.

No fusionar a `main` hasta superar estas pruebas.
