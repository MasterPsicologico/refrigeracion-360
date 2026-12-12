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

## Implementación y límites de esta rama

Esta rama conecta el webhook verificado de Meta con la captura conversacional de datos, la creación idempotente de una orden, el registro del historial y la entrega del enlace seguro de seguimiento. El formulario público también solicita ciudad y preferencia de fecha/franja; la orden registra esa preferencia sin marcarla como cita confirmada. Si el cliente cambia de canal, la conversación se vincula a la misma orden mediante su teléfono y se evita duplicar solicitudes. También se conserva la opción de solicitar atención humana. Las reglas puras de programación bilateral y consentimiento están probadas, pero la persistencia de propuestas de cita y la negociación de horarios desde WhatsApp aún requieren un endpoint transaccional y pruebas integradas con Meta/PostgreSQL.

No activar automatización autónoma ni desplegar a producción hasta completar esas conexiones y pruebas.
