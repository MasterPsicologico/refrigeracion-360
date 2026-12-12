# Customer journey omnicanal — Refrigeración 360

## Regla funcional definitiva

WhatsApp y la web son dos canales equivalentes para iniciar y completar una solicitud. Ninguno es obligatorio. Ambos deben escribir y leer el mismo expediente de cliente/orden, conservar los datos ya capturados y permitir cambiar de canal sin repetir preguntas.

WhatsApp debe soportar una atención guiada profesional, con preguntas contextuales y respuestas interactivas; la web permite completar el mismo conjunto de datos y consultar el seguimiento. El asistente no inventa precios, disponibilidad, diagnósticos, asignaciones ni citas.

## Datos mínimos compartidos

- Servicio del catálogo activo.
- Equipo, marca/modelo si se conoce y descripción del problema.
- Ciudad/municipio y dirección.
- Nombre y teléfono del cliente.
- Fecha y franja horaria preferidas.
- Evidencias/fotografías cuando sean útiles y el canal lo permita.

Los datos previamente registrados se pueden reutilizar solo cuando estén asociados de forma segura al mismo teléfono/cliente y el sistema pide confirmar o actualizar los datos que puedan haber cambiado.

## Programación bilateral obligatoria

1. La fecha elegida por el cliente es una preferencia, nunca una cita confirmada.
2. El técnico puede aceptar esa preferencia o proponer fecha/franja alternativa.
3. Una propuesta alternativa del técnico se envía al cliente con pregunta explícita y acciones visibles: aceptar, proponer otro horario o rechazar.
4. Si el cliente propone otra fecha, el técnico debe confirmarla.
5. Solo se confirma cuando cliente y técnico han aceptado exactamente la misma fecha y franja.
6. Un rechazo o una propuesta vencida devuelve el caso a gestión administrativa; no se confirma automáticamente.
7. Toda propuesta, respuesta y cambio debe registrarse con actor, fecha y hora, y reflejarse en la línea de tiempo.

## Mensajería y privacidad

- Los mensajes operativos se envían por eventos reales del expediente.
- Los mensajes proactivos fuera de la ventana de atención requieren plantilla aprobada por Meta y consentimiento aplicable.
- Los mensajes comerciales requieren consentimiento separado y mecanismo de baja.
- Las credenciales de Meta permanecen en secretos de despliegue, nunca en Git.
- Los enlaces de seguimiento deben usar tokens aleatorios no predecibles, almacenar solo su hash y limitar los datos personales expuestos.
- El webhook debe validar firma, organización, idempotencia de eventos y estados de entrega.
- El cliente puede solicitar atención humana en cualquier momento.

## Implementación de esta rama

### Programación bilateral persistente

- La API `POST /api/orders/:id/schedule` permite al administrador o al técnico asignado proponer una fecha y franja.
- Las propuestas se guardan en `appointment_proposals`, asociadas a organización y orden, con vencimiento de 48 horas, actor, aceptaciones y estado.
- El cliente puede aceptar, rechazar o pulsar “Cambiar horario” en WhatsApp. También puede responder desde el panel de seguimiento web usando su token privado. Para proponer otra fecha escribe `PROPONER AAAA-MM-DD HH:MM-HH:MM`, usando una de las franjas permitidas: `08:00-12:00`, `12:00-16:00` o `16:00-19:00`.
- El técnico asignado responde desde la API de programación. Una propuesta del técnico cuenta como aceptación técnica inicial; la del cliente cuenta como aceptación del cliente. La cita solo se confirma cuando la otra parte acepta exactamente esa misma propuesta.
- Las propuestas vencidas, rechazadas o sustituidas no confirman citas. Cambiar el técnico invalida propuestas y citas anteriores, limpia `scheduled_at` y registra el motivo en el historial.
- Cada propuesta, respuesta, expiración, rechazo y cambio de técnico se registra en `order_history`.

### Notificaciones y reglas Meta

- Los eventos se escriben en `notification_outbox` dentro de la misma transacción que el cambio de la orden/cita. La clave única por organización, evento y destinatario evita duplicados.
- El despachador registra intentos, entrega, errores y reintentos. Las notificaciones se guardan también en la conversación de WhatsApp cuando existe una conversación vinculada.
- Dentro de la ventana de atención se envían mensajes o botones interactivos de Meta. Fuera de la ventana solo se usa una plantilla aprobada y consentimiento explícito del cliente.
- El cliente puede escribir `ACEPTO NOTIFICACIONES` para activar actualizaciones operativas y `BAJA NOTIFICACIONES` para retirarlo. En el formulario web también existe una casilla opcional de consentimiento para actualizaciones de esa solicitud. Esto no activa mensajes comerciales.
- Variables de despliegue para fuera de ventana: `WHATSAPP_TEMPLATE_SCHEDULE_UPDATE`, `WHATSAPP_TEMPLATE_ORDER_UPDATE` y opcionalmente `WHATSAPP_TEMPLATE_LANGUAGE`. Los nombres deben coincidir con plantillas Utility aprobadas en la cuenta Meta y con tres variables de cuerpo.
- La firma del webhook, el mapeo de cuenta/organización, la deduplicación del mensaje y el aislamiento de estados de entrega se conservan.

### Pruebas y límites

- Se agregaron pruebas automatizadas con firma HMAC de prueba, mensajes interactivos simulados, respuestas de éxito y rechazo simuladas de Graph API, validación de fechas, reglas de consentimiento, estructura de persistencia y autorización del técnico.
- Estas pruebas no usan credenciales reales de Meta ni una base PostgreSQL de producción. La integración externa real requiere configurar los secretos, las plantillas aprobadas y probar con un número de WhatsApp de prueba antes de habilitar tráfico de clientes.
- No se debe fusionar a `main` ni activar el despliegue productivo hasta que las comprobaciones de CI estén verdes y se complete la validación del entorno de Meta.
