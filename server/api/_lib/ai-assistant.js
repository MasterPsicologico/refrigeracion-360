const NVIDIA_CHAT_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const DEFAULT_MODELS = [
  'z-ai/glm-5.3-flash',
  'minimaxai/minimax-m3.1-flash',
  'nvidia/nemotron-3.5-lightning-30b-a3b'
];
const FIELD_LIMITS = {
  equipment: 120,
  description: 1200,
  city: 100,
  address: 300,
  customer_name: 120,
  preferred_date: 40,
  preferred_time_window: 60
};

function clean(value, max = 1200) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function redactContactDetails(value) {
  return clean(value, 3000)
    .replace(/\b[\w.+-]+@[\w.-]+\.[A-Z]{2,}\b/gi, '[correo omitido]')
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, '[teléfono omitido]');
}

export function redactForModel(value) {
  return redactContactDetails(value)
    .replace(/\b(?:me llamo|mi nombre es|soy)\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)?/gi, '[nombre omitido]')
    .replace(/\b(?:calle|cll|carrera|cra|carr|avenida|av|diagonal|diag|transversal|tv)\s+[^,.;]{1,70}/gi, '[dirección omitida]');
}

export function parseAssistantJson(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) throw new Error('El modelo no devolvió contenido.');
  const normalized = text.replace(/^\`\`\`(?:json)?\s*/i, '').replace(/\s*\`\`\`$/, '');
  const start = normalized.indexOf('{');
  const end = normalized.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('La respuesta del modelo no contiene JSON válido.');
  return JSON.parse(normalized.slice(start, end + 1));
}

async function requestModel(model, messages, apiKey) {
  const response = await fetch(NVIDIA_CHAT_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.2,
      max_tokens: 1200,
      stream: false,
      chat_template_kwargs: { enable_thinking: false }
    }),
    signal: AbortSignal.timeout(22000)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(`NVIDIA HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  const message = result?.choices?.[0]?.message;
  const raw = typeof message?.content === 'string'
    ? message.content
    : Array.isArray(message?.content)
      ? message.content.map(part => part?.text || '').join('\n')
      : '';
  return { parsed: parseAssistantJson(raw), model: result.model || model };
}

export function normalizeAssistantTurn(value, services, currentData) {
  const allowedSlugs = new Set(services.map(service => service.slug));
  const requestedSlug = clean(value?.service_slug, 80);
  const serviceSlug = allowedSlugs.has(requestedSlug) ? requestedSlug : '';
  const extracted = {};
  if (value?.extracted && typeof value.extracted === 'object' && !Array.isArray(value.extracted)) {
    for (const [key, limit] of Object.entries(FIELD_LIMITS)) {
      const candidate = clean(value.extracted[key], limit);
      if (candidate) extracted[key] = candidate;
    }
  }
  const data = { ...currentData, ...extracted };
  if (serviceSlug) data.service_slug = serviceSlug;
  const nextField = Object.keys(FIELD_LIMITS).find(key => !clean(data[key], FIELD_LIMITS[key]));
  const handoff = value?.handoff === true;
  const reply = clean(value?.reply, 900);
  return {
    service_slug: serviceSlug,
    extracted,
    data,
    next_field: nextField || null,
    handoff,
    reply: reply || (nextField ? 'Para continuar con tu solicitud, ' + ({
      equipment: 'cuéntame qué equipo necesitas revisar.',
      description: 'descríbeme qué falla presenta el equipo.',
      city: 'indícame en qué ciudad estás.',
      address: 'compárteme la dirección del servicio.',
      customer_name: 'dime a nombre de quién registramos la solicitud.',
      preferred_date: 'dime qué fecha prefieres para la visita.',
      preferred_time_window: 'dime qué horario te conviene.'
    }[nextField]) : 'Gracias. Ya tengo la información necesaria para continuar.')
  };
}

/**
 * Conversational layer. The model may classify a service and extract intake fields,
 * but it cannot execute SQL, quote prices, confirm appointments or mutate orders.
 * All persisted actions remain validated by the existing application workflow.
 */
export async function runWhatsAppAssistant({ sql, organizationId, conversationId, incoming, currentData = {} }) {
  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) throw new Error('NVIDIA_API_KEY no está configurada.');
  if (process.env.VERCEL_ENV === 'production' && process.env.NVIDIA_AI_LIVE_ENABLED !== 'true') {
    throw new Error('La IA NVIDIA está protegida en producción hasta autorizar su uso con datos reales.');
  }
  const [services, history, knowledge] = await Promise.all([
    sql`select slug,name,description,equipment,service_type
      from service_catalog
      where organization_id=${organizationId} and active=true and archived=false and whatsapp_enabled=true
      order by sort_order,name limit 20`,
    sql`select direction,body from whatsapp_messages
      where conversation_id=${conversationId} and body is not null
      order by created_at desc limit 12`,
    sql`select category,title,content from ai_knowledge_entries
      where organization_id=${organizationId} and active=true and approval_status='approved'
      and (service_slug is null or service_slug=${currentData.service_slug || null})
      order by updated_at desc limit 12`
  ]);
  const configured = (process.env.NVIDIA_MODEL || '').trim();
  const fallbacks = (process.env.NVIDIA_FALLBACK_MODELS || '').split(',').map(x => x.trim()).filter(Boolean);
  const models = [...new Set([configured, ...fallbacks, ...DEFAULT_MODELS].filter(Boolean))];
  const safeServices = services.map(({ slug, name, description, equipment, service_type }) => ({
    slug, name, description, equipment, service_type
  }));
  const safeHistory = history.reverse().filter(row => row.direction === 'outbound').slice(-6).map(row => ({
    role: 'assistant',
    content: process.env.NVIDIA_SEND_CUSTOMER_PII === 'true' ? redactContactDetails(clean(row.body, 600)) : redactForModel(clean(row.body, 600))
  }));
  const allowCustomerData = process.env.NVIDIA_SEND_CUSTOMER_PII === 'true';
  const excludedFields = allowCustomerData ? ['phone','phone_e164','email','email_address'] : ['address','customer_name','phone','phone_e164','email','email_address'];
  const modelData = Object.fromEntries(Object.entries(currentData).filter(([key]) => !excludedFields.includes(key)));
  if (modelData.operational_context && typeof modelData.operational_context === 'object') {
    modelData.operational_context = Object.fromEntries(Object.entries(modelData.operational_context).filter(([key]) => allowCustomerData ? !['phone','email','email_address'].includes(key) : !['address','phone','customer_name','email','email_address'].includes(key)));
  }
  const fields = Object.keys(FIELD_LIMITS);
  const system = [
    'Eres el asistente conversacional oficial de Refrigeración 360, empresa de servicios de refrigeración, lavadoras y aire acondicionado en Colombia.',
    'Habla español colombiano natural, amable, profesional y breve. Mantén el contexto y evita repetir preguntas ya respondidas.',
    'Tu objetivo es entender al cliente, orientar, clasificar su servicio y recopilar los datos necesarios para crear una solicitud.',
    'Devuelve exclusivamente un objeto JSON válido con estas claves: reply (string), service_slug (string o null), extracted (objeto con campos conocidos), handoff (boolean).',
    'Los únicos service_slug permitidos son los del catálogo proporcionado. Nunca inventes servicios, precios, disponibilidad, diagnósticos confirmados, técnicos asignados ni citas.',
    'No afirmes que una orden, pago, cita o asignación quedó creada. El backend realiza esas acciones después de validar los datos.',
    'Puedes dar orientación general segura. No indiques al cliente abrir equipos, manipular electricidad, refrigerantes o componentes peligrosos.',
    'Si pide una persona, está molesto, describe riesgo/urgencia o el caso excede tu certeza, establece handoff=true y explícalo brevemente.',
    'Extrae únicamente información explícita del último mensaje y del contexto. No adivines datos. No reemplaces datos existentes con valores vacíos.',
    'Campos permitidos para extracted: ' + fields.join(', ') + '.',
    'Cuando no haya servicio seleccionado, identifica el servicio solo si la intención es clara; si no, pregunta qué equipo/servicio necesita y menciona opciones relevantes.',
    'Cuando haya servicio seleccionado, extrae cualquier dato que el cliente ya haya proporcionado y pregunta solo por el siguiente dato faltante.',
    'Si Datos actuales incluye operational_context, responde preguntas sobre la orden usando exclusivamente ese resumen; no inventes estados ni fechas.',
    'Datos no sensibles del formulario: ' + JSON.stringify(modelData),
    'Catálogo autorizado: ' + JSON.stringify(safeServices),
    'Base de conocimiento aprobada: ' + JSON.stringify(knowledge.map(k => ({ category:k.category,title:k.title,content:clean(k.content,1800) }))),
    'Si no encuentras una respuesta en el catálogo o conocimiento aprobado, dilo con honestidad y ofrece transferir a una persona.'
  ].join('\n');
  const messages = [
    { role: 'system', content: system + (allowCustomerData ? '\nPuedes utilizar nombre y dirección proporcionados por el cliente para registrar y verificar la solicitud. No repitas la dirección completa salvo para confirmar que la entendiste. Nunca inventes una ubicación.' : '\nLos datos personales se gestionan en el backend y no se envían al modelo en esta modalidad.') },
    ...safeHistory,
    { role: 'user', content: allowCustomerData ? redactContactDetails(incoming) : redactForModel(incoming) }
  ];

  let lastError;
  const startedAt = Date.now();
  for (const model of models.slice(0, 3)) {
    try {
      const result = await requestModel(model, messages, apiKey);
      const turn = normalizeAssistantTurn(result.parsed, safeServices, currentData);
      await sql`insert into ai_assistant_events
        (organization_id,conversation_id,provider,model,event_type,latency_ms,success,metadata)
        values(${organizationId},${conversationId},'nvidia',${result.model},'conversation',
          ${Date.now() - startedAt},true,${sql.json({ handoff:turn.handoff, service_slug:turn.service_slug || currentData.service_slug || null, extracted_fields:Object.keys(turn.extracted) })})`;
      return { ...turn, model: result.model };
    } catch (error) {
      lastError = error;
      if ([401,403].includes(error.status)) break;
    }
  }
  await sql`insert into ai_assistant_events
    (organization_id,conversation_id,provider,model,event_type,success,error_code,metadata)
    values(${organizationId},${conversationId},'nvidia',${models[0] || 'unknown'},'conversation',false,
      ${String(lastError?.status || lastError?.name || 'MODEL_ERROR').slice(0,80)},
      ${sql.json({ fallback_attempts:Math.min(models.length,3) })})`;
  throw lastError || new Error('No hay modelos NVIDIA disponibles.');
}
