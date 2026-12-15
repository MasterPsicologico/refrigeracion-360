# Centro de control, operaciones y pruebas integrales — Refrigeración 360

## 1. Panel de conocimientos y rendimiento
- UI: pestañas Rendimiento, Conocimientos y Probar conversación.
- CRUD de conocimiento: POST crea en estado pending; PATCH permite aprobar, rechazar, activar y desactivar; solo owner/admin.
- Métricas: total, éxitos, fallos, latencia media, actividad 24h, rendimiento por modelo y eventos recientes.
- No se almacenan prompts ni mensajes de prueba completos en el registro de métricas.
- Conocimiento aprobado se filtra por organización y servicio.

## 2. Operaciones controladas
- La IA conversacional existente puede clasificar, extraer campos y transferir a una persona. No debe ejecutar SQL ni mutar órdenes.
- Operaciones existentes y validadas por backend: asignación de técnicos mediante PATCH /api/orders/:id, estado mediante el mismo recurso y propuestas/aceptaciones de agenda mediante POST /api/orders/:id/schedule.
- Las reglas de capacidad, cobertura, perfil aprobado, habilidades verificadas, permisos y doble aceptación se mantienen en el backend.
- El panel administrativo sigue siendo el punto de confirmación humana. No se permite que una respuesta del modelo sea por sí sola autorización para asignar o confirmar una cita.
- Antes de habilitar invocación autónoma de herramientas, implementar propuestas firmadas/expirables y confirmación explícita en UI. No habilitar ejecución directa desde texto libre.

## 3. Prueba real NVIDIA
- UI Centro de control > Probar conversación llama POST /api/ai/playground.
- Prueba inferencia real con NVIDIA_API_KEY en el entorno actual, hasta tres modelos configurados/candidatos, y registra modelo, resultado y latencia.
- Solo usar texto sintético. No introducir nombres, teléfonos, direcciones ni información de clientes.\n- NVIDIA_SEND_CUSTOMER_PII permanece desactivado por defecto. El backend guarda nombre y dirección exactos; si se autoriza la transmisión al proveedor, la variable permite enviar esos campos para tareas que los requieran. El teléfono nunca se envía al modelo.
- Esta prueba valida inferencia y respuesta conversacional; no demuestra autorización comercial del endpoint ni prueba todos los caminos del webhook de WhatsApp.

## 4. Prueba Meta de extremo a extremo
- GET /api/ai/meta-readiness revisa presencia de variables (no prueba validez).
- scripts/meta-e2e.mjs consulta el número, la WABA y una plantilla aprobada con Graph API.
- El envío requiere META_E2E_SEND=true y un META_TEST_RECIPIENT autorizado; por defecto solo hace preflight.
- Variables requeridas: WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_WABA_ID, WHATSAPP_VERIFY_TOKEN, META_APP_SECRET, META_TEST_RECIPIENT, META_TEST_TEMPLATE y WHATSAPP_API_VERSION.
- La prueba de entrega entrante requiere Meta real: enviar el mensaje desde el destinatario de prueba, comprobar la firma X-Hub-Signature-256, verificar deduplicación por wamid y confirmar la respuesta del webhook en logs/base de datos. No puede declararse completada hasta que Meta entregue el webhook real.
- Nunca usar números de clientes reales para pruebas; usar número de QA autorizado y plantilla aprobada.

## Seguridad
- Separación por organization_id y control owner/admin en panel y endpoints.
- El backend conserva la autoridad final sobre agenda, asignación, estados y pagos.
- Las credenciales se guardan únicamente como variables de entorno, nunca en Git.
