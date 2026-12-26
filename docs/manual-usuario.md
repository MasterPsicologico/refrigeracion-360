# Manual general y operativo de REFRIGERACIÓN 360°

**Versión:** 1.0  
**Fecha:** 10 de diciembre de 2026  
**Estado:** Documento vivo. Debe actualizarse cada vez que se agregue, cambie o retire una función.

> Este manual distingue las funciones que existen en el código de las capacidades planeadas. No debe interpretarse una guía de una función futura como prueba de que ya está habilitada en producción.

## 1. Propósito y principios del ecosistema

REFRIGERACIÓN 360° conecta clientes, negocios propietarios, administradores, técnicos y aliados para gestionar solicitudes, órdenes, atención, evidencias, pagos y garantías. La plataforma tecnológica y cada negocio participante son entidades diferentes.

Principios obligatorios:

1. Cada persona utiliza su propia cuenta y los permisos de su rol.
2. Cada negocio conserva sus datos, documentos, contabilidad y responsabilidades fiscales separados.
3. El vendedor legal que presta el servicio debe emitir la factura que corresponda. La plataforma no debe facturar ventas ajenas como si fueran propias.
4. Los pagos directos a un técnico requieren autorización del negocio, trazabilidad del recaudo y conciliación.
5. Un comprobante cargado no equivale a una confirmación bancaria.
6. Una constancia de servicio no sustituye una factura electrónica tributaria.
7. Toda función debe tener documentación para usuario, administrador y soporte técnico cuando aplique.
8. Cada cambio debe indicar qué está disponible, qué requiere configuración y qué sigue pendiente.

## 2. Roles y alcance

### Propietario de negocio (rol actual: owner)
Administra la organización a la que pertenece: consulta operación, organiza equipo y supervisa órdenes. El rol owner actual no equivale automáticamente a un superadministrador global de la plataforma.

### Administrador (admin)
Gestiona actividades operativas autorizadas por el propietario. No adquiere por ello la titularidad legal, tributaria o bancaria del negocio.

### Técnico/trabajador (technician)
Atiende las órdenes que le asignan, actualiza estados y carga evidencias. Su vínculo laboral o contractual debe definirse fuera de la etiqueta técnica del sistema y documentarse correctamente.

### Cliente (customer)
Solicita servicios y puede consultar el seguimiento público disponible. Las funciones de portal autenticado, historial completo y documentos están en evolución.

### Propietario global de la plataforma
Es el titular de la empresa que opera el software. Debe tener una identidad y permisos globales separados de los propietarios de cada organización. La consola SaaS, consolidación de comisiones y aislamiento global están sujetos a desarrollo y validación.

## 3. Primer ingreso y navegación

1. Ingresa con tus credenciales individuales.
2. Comprueba el nombre y el rol que aparecen en el menú.
3. Revisa únicamente las secciones visibles para tu permiso.
4. Abre Centro de aprendizaje antes de utilizar un módulo desconocido.
5. No registres información real de prueba ni compartas claves.
6. Cierra sesión al finalizar en equipos compartidos.

Menú actual: Panel, Órdenes, WhatsApp, Red de aliados, Equipo (según rol), Mi perfil y Centro de aprendizaje. La disponibilidad exacta puede variar por rol y versión desplegada.

## 4. Panel y órdenes

### Panel
Muestra indicadores de órdenes cargadas y actividad según los datos disponibles. Los indicadores operativos no deben confundirse con estados financieros contables ni con ventas conciliadas.

### Crear una orden
1. Verifica el cliente y sus datos de contacto.
2. Registra dirección, equipo, tipo de servicio y descripción.
3. Registra fecha y valor estimado si se conocen.
4. Guarda y verifica que la orden aparezca en el listado.
5. Asigna un técnico habilitado.
6. Mantén el historial de cambios y evidencias.

### Seguimiento de estado
Actualiza cada estado únicamente cuando ocurra. La secuencia habitual es pendiente, asignado, aceptado, en camino, en proceso y terminado. Cancelaciones deben tener una razón. Un estado operativo de terminado no equivale a pago conciliado ni a factura emitida.

### Evidencias
Adjunta imágenes pertinentes, legibles y relacionadas con la orden. Evita datos personales de terceros. Conserva el historial y respeta las políticas de acceso y retención.

## 5. WhatsApp y CRM

1. Abre la bandeja.
2. Busca el número o la conversación.
3. Verifica la identidad del cliente.
4. Asocia la conversación a la ficha correcta.
5. Asigna responsable y transfiere a atención humana cuando sea necesario.
6. Crea la orden desde la conversación cuando corresponda.
7. Verifica el vínculo entre conversación, cliente y orden.
8. Respeta las ventanas de atención, plantillas aprobadas y políticas de Meta.

Alcance actual: existe una base de bandeja, asociación CRM y envío inicial. La integración real con Meta, credenciales por organización, sincronización completa de plantillas, multimedia, Flows, IA y pruebas E2E requieren etapas adicionales. No se debe afirmar que un número real está conectado hasta completar la configuración y pruebas con Meta.

## 6. Red de aliados

El perfil debe reflejar habilidades reales y verificables. Los documentos deben estar vigentes. El envío a revisión no significa aprobación. La asignación de servicios debe respetar las habilidades aprobadas, zona y disponibilidad.

Antes de activar un aliado, documentar:
- Identidad y datos de contacto.
- Habilidades, experiencia y certificaciones.
- Relación contractual o laboral.
- Cobertura geográfica.
- Responsabilidad por diagnóstico, calidad y garantía.
- Tratamiento de datos y reglas de pago.
- Política de comisiones, devoluciones y disputas.

## 7. Pagos, QR y conciliación

### Modelo operativo propuesto
El cliente paga directamente al negocio vendedor o a un técnico expresamente autorizado para recaudar por cuenta del negocio. La plataforma no recibe ni custodia esos fondos en el modelo directo.

### Procedimiento de cobro
1. El negocio identifica al vendedor legal y al titular de la cuenta receptora.
2. Publica únicamente medios de pago cuya titularidad y autorización hayan sido verificadas.
3. Informa al cliente el titular, entidad, importe y conceptos.
4. El cliente verifica destinatario y valor en su aplicación bancaria.
5. El receptor comprueba el abono en la cuenta real.
6. La orden guarda referencia, fecha, valor, método, receptor y soporte.
7. Si un técnico recibe por cuenta del negocio, se registra y concilia la obligación de entregar los fondos.
8. Se concilian pagos, extractos, devoluciones y saldos.

**No es verificación:** una captura de pantalla, un PDF aislado o el mensaje del técnico.  
**Sí es evidencia complementaria:** comprobante original más referencia y conciliación con el movimiento de la cuenta receptora.

El QR de Nequi Negocios y sus tarifas/condiciones deben confirmarse con Nequi antes de operar. La gratuidad de un QR no significa que toda operación de recaudo de terceros esté autorizada ni que una plataforma pueda utilizar una cuenta personal como cuenta concentradora.

Alcance de software: el módulo de pagos directos está implementado en la rama de desarrollo `feature/direct-ally-payments`: perfil QR por aliado, visualización del QR en seguimiento público para aliados aprobados con orden terminada, reporte de cobro con separación de mano de obra y repuestos, verificación administrativa, cálculo del 5% sobre mano de obra y registro de liquidaciones semanales. No hay integración API con Nequi ni verificación bancaria automática. La habilitación en producción requiere revisión, despliegue, migración aditiva y pruebas E2E.

## 8. Factura, constancia y garantía: no son el mismo documento

### Factura electrónica
Documento tributario del vendedor real, emitido y validado conforme a DIAN cuando exista obligación. La factura debe utilizar la identidad fiscal, numeración y mecanismo autorizado del contribuyente.

### Comprobante de pago
Soporte de una operación financiera. No reemplaza automáticamente la factura.

### Constancia digital de servicio
Documento operativo que resume orden, cliente, vendedor, técnico, trabajo, conceptos, pago reportado/verificado y condiciones de garantía. No debe llamarse factura tributaria ni mostrar CUFE o validación DIAN inexistentes.

### Garantía
Debe identificar responsable, plazo, cobertura, exclusiones, fecha de inicio y canal de reclamación. El responsable legal depende de la relación contractual y de la normativa de protección al consumidor; no se debe transferir automáticamente toda responsabilidad al técnico ni a la plataforma sin revisión jurídica.

## 9. Ecosistema tributario colombiano por negocio

Cada organización debe tener una ficha fiscal propia y separada:

- Tipo de persona y razón social/nombre.
- NIT o identificación.
- RUT actualizado.
- Responsabilidades tributarias.
- Régimen y obligaciones según el caso.
- Responsabilidad de IVA, retenciones y demás impuestos aplicables.
- Dirección y datos fiscales.
- Estado de obligación de facturar.
- Resolución y rangos de numeración cuando correspondan.
- Software/proveedor tecnológico, habilitación y credenciales DIAN cuando aplique.
- Contador responsable y fechas de revisión.

### Flujo de facturación
1. Identifica quién vende realmente el servicio.
2. Revisa con el contador la obligación de facturar y las excepciones vigentes.
3. Configura el sistema de facturación autorizado para ese NIT.
4. Emite la factura desde la identidad del vendedor.
5. Obtén validación DIAN y conserva XML, representación gráfica, CUFE y respuesta cuando correspondan.
6. Emite notas crédito/débito por los mecanismos autorizados, sin borrar la factura original.
7. Concilia factura, cobro, extracto y orden.

### Documento soporte
Cuando un contribuyente obligado necesita soportar adquisiciones a sujetos no obligados a expedir factura y se cumplen los requisitos, el comprador debe revisar con su contador la generación del documento soporte electrónico. No es una factura emitida al cliente ni se genera automáticamente por cada orden.

### Contabilidad
Cada negocio debe llevar registros conforme al marco contable aplicable. Como mínimo, el diseño del sistema debe contemplar comprobantes, plan de cuentas, libro diario, mayor, auxiliares, cuentas por cobrar/pagar, inventario, costos, gastos, impuestos, conciliaciones, cierres, ajustes auditables y exportaciones.

La plataforma no reemplaza al contador público ni determina por sí sola el régimen tributario. No presentar declaraciones ni calcular obligaciones definitivas sin parametrización, validación profesional y autorización.

## 10. Contabilidad separada de la plataforma

La plataforma registra sus ingresos por software, suscripciones o comisiones según el contrato y el hecho económico. Cada negocio registra sus propias ventas y gastos.

Ejemplo ilustrativo: negocio vende un servicio por $300.000 y la comisión acordada es 5% sobre una base de $300.000. El negocio registra la venta según su contabilidad; la plataforma registra $15.000 de ingreso por comisión y documenta su servicio al negocio cuando corresponda. El negocio registra el gasto por comisión si cumple los requisitos contables y fiscales. El tratamiento de IVA, retenciones y base de cálculo debe definirse por contrato y contador.

No se debe registrar el total de ventas de todos los negocios como ingreso de la plataforma si esta actúa como intermediaria y no como vendedor principal.

## 11. Cierre mensual recomendado

1. Cierra órdenes operativas y clasifica las canceladas.
2. Revisa facturas emitidas, notas y documentos soporte.
3. Concilia cada cuenta bancaria y medio de pago.
4. Concilia recaudos hechos por técnicos autorizados.
5. Revisa cartera, cuentas por pagar, inventario y costos.
6. Calcula comisiones con las reglas contractuales.
7. Registra gastos y soportes de la plataforma.
8. Revisa impuestos, retenciones y obligaciones con el contador.
9. Genera reportes y conserva soportes.
10. El contador revisa, ajusta y autoriza el cierre.

## 12. Seguridad y protección de datos

- Usa cuentas individuales y contraseñas fuertes.
- Nunca guardes claves bancarias, códigos OTP o contraseñas de terceros.
- Limita acceso por rol y organización.
- Protege documentos fiscales, comprobantes e identificaciones.
- Evita cargar información innecesaria.
- Registra accesos, cambios y aprobaciones.
- Atiende solicitudes de titulares y aplica política de tratamiento y retención de datos.
- Reporta incidentes de seguridad de inmediato.

## 13. Estado de funciones

**Implementado en la rama documentada:** panel operativo, órdenes, asignaciones, historial y evidencias; bandeja base de WhatsApp y asociación CRM; red de aliados con habilidades, revisión y evaluaciones.

**Parcial o requiere configuración real:** WhatsApp con Meta, roles y permisos finos, despliegue, datos de producción y pruebas end-to-end.

**Pendiente:** integración bancaria/Nequi por API (si el proveedor la autoriza), conciliación bancaria automática, carga y verificación automatizada de comprobantes, factura electrónica DIAN multiempresa, ERP de doble partida, declaraciones, constancia PDF y gestión integral de garantías. El módulo directo de QR y liquidaciones ya está en la rama de desarrollo, sujeto a revisión y despliegue.

## 14. Regla para futuras versiones del producto

Cada nueva función debe incorporar:
1. Objetivo y beneficio.
2. Roles autorizados.
3. Requisitos previos.
4. Instrucciones numeradas de principio a fin.
5. Campos explicados y ejemplos.
6. Errores frecuentes y solución.
7. Riesgos, privacidad y responsabilidades.
8. Estado: disponible, parcial, requiere configuración o planeado.
9. Fecha y versión de actualización.
10. Pruebas que confirmen que la guía coincide con el comportamiento real.

## 15. Fuentes oficiales para validar obligaciones

- DIAN: https://www.dian.gov.co/
- Portal de factura electrónica DIAN: https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/
- Normativa DIAN y resoluciones: https://www.dian.gov.co/normatividad/
- Superintendencia de Industria y Comercio: https://www.sic.gov.co/

Consultar siempre la normativa vigente y el caso concreto de cada contribuyente. Este manual es educativo y operativo, no asesoría tributaria individual.
