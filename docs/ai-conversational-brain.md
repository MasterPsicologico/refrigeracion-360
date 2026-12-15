# Cerebro conversacional IA — Refrigeración 360

## Estado de esta implementación

Esta capa conecta NVIDIA NIM al webhook de WhatsApp existente. El objetivo es preparar el backend conversacional antes de activar las credenciales definitivas de Meta.

### Flujo

1. Meta entrega un mensaje al webhook firmado.
2. El backend identifica la organización usando el mapeo real WABA + phone_number_id.
3. Se guarda el mensaje entrante y se carga el contexto reciente de esa conversación.
4. El asistente consulta el catálogo de servicios y únicamente el conocimiento empresarial aprobado.
5. NVIDIA devuelve una respuesta estructurada: texto, categoría de servicio, datos extraídos y posible transferencia humana.
6. El backend valida el slug contra el catálogo y limita los campos extraídos por tipo y longitud.
7. La aplicación existente recopila los datos y crea la orden mediante su transacción PostgreSQL; la IA no escribe órdenes directamente.
8. Para conversaciones con orden vinculada, la IA recibe un resumen de solo lectura del estado real de esa orden.
9. Cada intento se registra en ai_assistant_events sin guardar prompts completos ni secretos.

## Modelos

Orden inicial de candidatos:
- z-ai/glm-5.3-flash
- minimaxai/minimax-m3.1-flash
- nvidia/nemotron-3.5-lightning-30b-a3b

Se puede establecer NVIDIA_MODEL para fijar el primero y NVIDIA_FALLBACK_MODELS como lista separada por comas. El backend intenta hasta tres candidatos por turno. La selección definitiva debe basarse en pruebas de latencia, calidad en español, JSON, disponibilidad y límites reales de la cuenta.

## Variables de entorno

- NVIDIA_API_KEY: clave privada NVIDIA ya utilizada por la prueba de conectividad.
- NVIDIA_MODEL: opcional, modelo principal.
- NVIDIA_FALLBACK_MODELS: opcional, IDs separados por comas.
- NVIDIA_AI_LIVE_ENABLED: solo habilitar en Production cuando el proveedor autorice el uso comercial y se haya aprobado el tratamiento de datos reales.\n- NVIDIA_SEND_CUSTOMER_PII: opcional, por defecto desactivado. Si se habilita tras verificar condiciones del proveedor y autorización aplicable, permite que el modelo reciba nombre y dirección necesarios para el servicio. Los teléfonos, números de WhatsApp y correos siguen excluidos. La base de datos conserva los datos independientemente de esta opción. Si no está en `true`, el webhook de Production conserva el flujo determinista y no llama a NVIDIA.

No guardar claves en GitHub ni incluirlas en registros. No hace falta compartirlas por chat.

## Conocimiento empresarial

La tabla ai_knowledge_entries separa el conocimiento por organización y categoría. Los documentos nuevos se crean como pending y la IA solo consulta entradas approved y activas.

Endpoints administrativos (owner/admin):
- GET /api/ai/knowledge — listar conocimiento.
- POST /api/ai/knowledge — crear una entrada pendiente { title, content, category?, service_slug? }.
- PATCH /api/ai/knowledge — aprobar/rechazar/activar/desactivar { id, action }.

La aprobación es explícita. La IA no puede editar por sí sola su base de conocimiento.

## Límites de seguridad

- La IA no ejecuta SQL generado por el modelo.
- No inventa precios, citas confirmadas, disponibilidad ni técnicos asignados.
- No confirma pagos ni modifica estados de órdenes.
- La creación de solicitudes continúa usando las transacciones y validaciones existentes.
- La transferencia humana marca handoff_required y detiene la recopilación automática.
- Las respuestas fallidas del proveedor no deben detener el webhook: se conserva el flujo determinista anterior.
- Las conversaciones con orden reciben solo un resumen operativo mínimo; no se exponen direcciones ni datos sensibles al prompt.
- Se minimizan datos personales enviados al modelo y se excluye del historial del prompt el texto entrante previo. El endpoint de prueba gratuito de NVIDIA advierte que puede registrar entradas/salidas; no enviar información personal o confidencial sin permiso expreso.
- La base de conocimiento debe contener información revisada por la empresa.

## Pendiente antes de activar WhatsApp real

1. Ejecutar build y pruebas de CI de esta rama.
2. Probar cada modelo desde el entorno Preview de Vercel con conversaciones controladas.
3. Crear y aprobar conocimiento de precios, cobertura, horarios, garantías, alquiler, servicios y políticas.
4. Añadir una interfaz administrativa para editar y aprobar conocimiento y consultar métricas de IA.
5. Probar webhook firmado, duplicados, límites, multimedia, transferencia humana y creación de órdenes de extremo a extremo.
6. Configurar y validar las credenciales de Meta, el WABA y el phone_number_id reales.
7. Verificar que el uso del endpoint NVIDIA elegido está autorizado para el uso comercial previsto. Los endpoints de prueba gratuitos de NVIDIA pueden estar limitados a desarrollo/evaluación; no se debe abrir atención comercial real con una modalidad no autorizada.

La API de WhatsApp no es necesaria para desarrollar y probar el núcleo de IA en Preview, pero sí para completar la prueba de extremo a extremo con clientes reales.
