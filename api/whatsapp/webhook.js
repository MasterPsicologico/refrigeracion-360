import { createHmac, timingSafeEqual } from 'node:crypto';
import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { resolveBusiness } from '../_lib/business-router.js';
import { generateBusinessReply } from '../_lib/business-assistant.js';
import { sendWhatsAppText } from '../_lib/whatsapp-send.js';

export const config = { api: { bodyParser: false } };

async function readRawBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) throw Object.assign(new Error('Webhook demasiado grande.'), { status: 413 });
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function validSignature(raw, signature) {
  const secret = process.env.META_APP_SECRET;
  if (!secret || !signature || !signature.startsWith('sha256=')) return false;
  const expected = Buffer.from('sha256=' + createHmac('sha256', secret).update(raw).digest('hex'));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

function messageText(message) {
  if (message.type === 'text') return message.text?.body || '';
  if (message.type === 'button') return message.button?.text || '';
  if (message.type === 'interactive') {
    return message.interactive?.button_reply?.title ||
      message.interactive?.list_reply?.title || '';
  }
  return message.image?.caption || message.video?.caption ||
    message.document?.caption || '';
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const mode = req.query?.['hub.mode'];
    const token = req.query?.['hub.verify_token'];
    const challenge = req.query?.['hub.challenge'];
    if (mode === 'subscribe' && token && token === process.env.WHATSAPP_VERIFY_TOKEN) {
      res.setHeader('Content-Type', 'text/plain');
      return res.status(200).send(String(challenge || ''));
    }
    return res.status(403).send('Forbidden');
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  try {
    const raw = await readRawBody(req);
    if (!validSignature(raw, req.headers['x-hub-signature-256'])) {
      return res.status(401).json({ error: 'Firma de Meta no válida.' });
    }

    const event = JSON.parse(raw.toString('utf8'));
    if (event.object !== 'whatsapp_business_account') {
      return res.status(200).json({ received: true, ignored: true });
    }

    const configuredPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    if (!configuredPhoneId) return res.status(503).json({ error: 'WhatsApp todavía no está configurado en Vercel.' });

    await ensureSchema();
    const sql = db();
    const [organization] = await sql`select id from organizations order by created_at asc limit 1`;
    if (!organization) return res.status(503).json({ error: 'Refrigeración 360 todavía no tiene una empresa configurada.' });

    for (const entry of event.entry || []) {
      for (const change of entry.changes || []) {
        if (change.field !== 'messages') continue;
        const value = change.value || {};
        if (value.metadata?.phone_number_id !== configuredPhoneId) continue;

        for (const status of value.statuses || []) {
          const stamp = status.timestamp ? new Date(Number(status.timestamp) * 1000) : new Date();
          if (status.status === 'delivered') {
            await sql`update whatsapp_messages set delivery_status='delivered', delivered_at=${stamp} where external_message_id=${status.id}`;
          } else if (status.status === 'read') {
            await sql`update whatsapp_messages set delivery_status='read', read_at=${stamp}, delivered_at=coalesce(delivered_at,${stamp}) where external_message_id=${status.id}`;
          } else if (status.status === 'sent' || status.status === 'failed') {
            await sql`update whatsapp_messages set delivery_status=${status.status} where external_message_id=${status.id}`;
          }
        }

        for (const message of value.messages || []) {
          const waId = String(message.from || '');
          if (!/^\d{8,15}$/.test(waId) || !message.id) continue;
          const contact = (value.contacts || []).find(item => item.wa_id === waId);
          const customerName = contact?.profile?.name || null;
          const phone = '+' + waId;
          const body = messageText(message).slice(0, 10000);
          const type = String(message.type || 'unknown').slice(0, 40);

          const [previousConversation] = await sql`
            select id, business_id
            from whatsapp_conversations
            where organization_id=${organization.id} and wa_id=${waId}
          `;
          const route = await resolveBusiness(sql, organization.id, body, previousConversation?.business_id || null);
          const routeCandidates = route.candidates.map(item => item.id);
          const [conversation] = await sql`
            insert into whatsapp_conversations
              (organization_id, wa_id, customer_name, phone_e164, business_id,
               business_route_status, business_route_candidates,
               last_message_at, last_inbound_at, updated_at)
            values
              (${organization.id}, ${waId}, ${customerName}, ${phone}, ${route.business?.id || null},
               ${route.reason}, ${sql.json(routeCandidates)},
               now(), now(), now())
            on conflict (organization_id, wa_id) do update set
              customer_name = coalesce(excluded.customer_name, whatsapp_conversations.customer_name),
              business_id = excluded.business_id,
              business_route_status = excluded.business_route_status,
              business_route_candidates = excluded.business_route_candidates
            returning id
          `;

          const storedPayload = {
            ...message,
            _business_routing: {
              status: route.reason,
              business_id: route.business?.id || null,
              candidates: routeCandidates
            }
          };
          const [inserted] = await sql`
            insert into whatsapp_messages
              (conversation_id, external_message_id, direction, message_type, body, delivery_status, is_read, payload)
            values
              (${conversation.id}, ${message.id}, 'inbound', ${type}, ${body || null}, 'received', false, ${sql.json(storedPayload)})
            on conflict (external_message_id) do nothing
            returning id
          `;
          if (inserted) {
            await sql`update whatsapp_conversations set last_message_at=now(), last_inbound_at=now(), updated_at=now() where id=${conversation.id}`;

            // The same WhatsApp line can serve multiple businesses. Ask the customer
            // to choose when routing is unclear; never guess between businesses.
            if (!route.business && route.candidates.length > 0 &&
                ['menu_requested','no_match','ambiguous','ambiguous_switch'].includes(route.reason)) {
              const menu = '¡Hola! Para dirigirte al equipo correcto, elige el negocio con el que deseas hablar:\\n' +
                route.candidates.map((item, index) => (index + 1) + '. ' + item.name).join('\n') +
                '\\n\\nResponde con el número o escribe el nombre del negocio.';
              await sendWhatsAppText({
                conversationId: conversation.id, to: waId, body: menu,
                source: 'business_router', metadata: { routing_status: route.reason }
              });
            } else if (route.business && body && process.env.AI_API_KEY && process.env.AI_MODEL) {
              const result = await generateBusinessReply({
                organizationId: organization.id,
                businessId: route.business.id,
                conversationId: conversation.id,
                question: body,
                customerName
              });
              if (result.needsHuman) {
                await sql`
                  update whatsapp_conversations
                  set handoff_required=true, status=case when status='closed' then 'open' else status end, updated_at=now()
                  where id=${conversation.id} and organization_id=${organization.id}
                `;
              }
              await sendWhatsAppText({
                conversationId: conversation.id, to: waId, body: result.reply,
                source: 'business_assistant',
                metadata: {
                  business_id: route.business.id,
                  assistant_reason: result.reason,
                  knowledge_source_ids: result.sources
                }
              });
            } else if (route.business && body) {
              const [businessProfile] = await sql`
                select fallback_message from business_profiles
                where id=${route.business.id} and organization_id=${organization.id}
              `;
              await sql`
                update whatsapp_conversations set handoff_required=true,
                  status=case when status='closed' then 'open' else status end,
                  updated_at=now()
                where id=${conversation.id} and organization_id=${organization.id}
              `;
              await sendWhatsAppText({
                conversationId: conversation.id, to: waId,
                body: businessProfile?.fallback_message || 'Recibimos tu mensaje. Una persona del equipo continuará la atención.',
                source: 'business_assistant_fallback',
                metadata: { business_id: route.business.id, assistant_reason: 'ai_not_configured' }
              });
            }
          }
        }
      }
    }

    return res.status(200).json({ received: true });
  } catch (error) {
    console.error('WhatsApp webhook error:', error);
    return res.status(error.status || 500).json({ error: error.message || 'No se pudo procesar el webhook.' });
  }
}
