# Base multiempresa

## Objetivo

Permitir que una organización administre varios negocios desde el mismo panel y prepare un único número de WhatsApp para atenderlos con información y contexto separados.

## Modelo de datos inicial

- `business_profiles`: identidad, sector, saludo, mensaje de respaldo y palabras clave de enrutamiento de cada negocio.
- `business_services`: catálogo independiente de servicios y precios por negocio.
- `business_knowledge`: contenido textual de conocimiento asociado a un negocio.
- `whatsapp_conversations.business_id`: contexto de negocio asignado a cada conversación.

La migración se ejecuta mediante `ensureSchema()` y crea un perfil inicial usando el nombre de la organización existente.

## Endpoints administrativos

Todos requieren sesión y rol owner/admin. Los registros se limitan a `organization_id` del usuario autenticado.

- `GET/POST /api/businesses`: listar y crear negocios.
- `GET/PATCH /api/businesses/:id`: consultar y actualizar perfil.
- `GET/POST /api/businesses/:id/services`: consultar y crear servicios.
- `GET/POST /api/businesses/:id/knowledge`: consultar y guardar contenido textual de conocimiento.

El endpoint de conocimiento recibe texto ya extraído; todavía no procesa archivos PDF/DOCX/XLSX directamente. La carga de archivos, extracción de texto, almacenamiento seguro y búsqueda semántica son fases posteriores.

## Enrutamiento de WhatsApp

La base de datos ya permite asociar una conversación con un negocio, pero la selección automática del negocio todavía no está activada. Antes de responder automáticamente, se debe implementar un router que:

1. Respete el negocio confirmado en la conversación.
2. Use enlaces/códigos de entrada o una selección explícita cuando exista.
3. Clasifique el mensaje con la información de los negocios activos.
4. Pida aclaración cuando haya ambigüedad.
5. Nunca mezcle documentos, servicios, precios ni datos entre negocios.

## Pendiente

- Interfaz de administración de negocios, servicios y documentos.
- Carga de archivos y extracción segura de PDF, DOCX, XLSX y texto.
- Motor de búsqueda documental y respuestas con referencias internas.
- Router multiempresa para un solo número de WhatsApp.
- Motor de IA, límites de confianza, derivación humana y auditoría.
- Pruebas automatizadas, build de Preview y pruebas con datos de prueba antes de integrar a producción.
