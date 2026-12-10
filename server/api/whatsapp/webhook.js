import { createHmac, timingSafeEqual } from 'node:crypto';
import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';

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

    await ensureSchema();
    const sql = db();

    for (const entry of event.entry || []) {
      for (const change of entry.changes || []) {
        if (change.field !== 'messages') continue;
        const value = change.value || {};
        const phoneNumberId = String(value.metadata?.phone_number_id || '');
        const wabaId = String(entry.id || '');
        if (!phoneNumberId || !wabaId) continue;

        // Resolve every event from Meta's own metadata; never guess an organization.
        const [account] = await sql`
          select organization_id
          from whatsapp_business_accounts
          where phone_number_id=${phoneNumberId}
            and waba_id=${wabaId}
            and active=true
        `;
        if (!account) {
          console.warn('WhatsApp webhook ignored: no active organization mapping for phone_number_id/WABA', phoneNumberId, wabaId);
          continue;
        }

        for (const status of value.statuses || []) {
          const stamp = status.timestamp ? new Date(Number(status.timestamp) * 1000) : new Date();
          if (status.status === 'delivered') {
            await sql`update whatsapp_messages set delivery_status='delivered', delivered_at=${stamp} where external_message_id=${status.id} and exists (select 1 from whatsapp_conversations c where c.id=whatsapp_messages.conversation_id and c.organization_id=${account.organization_id})`;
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
          const [customer] = await sql`
            insert into customers (organization_id, full_name, phone_e164, source, updated_at)
            values (${account.organization_id}, ${customerName || phone}, ${phone}, 'whatsapp', now())
            on conflict (organization_id, phone_e164) do update
              set full_name=case when customers.full_name=customers.phone_e164 and excluded.full_name<>excluded.phone_e164 then excluded.full_name else customers.full_name end,
                  updated_at=now()
            returning id
          `;
          const body = messageText(message).slice(0, 10000);
          const type = String(message.type || 'unknown').slice(0, 40);

          const [conversation] = await sql`
            insert into whatsapp_conversations
              (organization_id, wa_id, customer_name, phone_e164, customer_id, last_message_at, last_inbound_at, updated_at)
            values
              (${account.organization_id}, ${waId}, ${customerName}, ${phone}, ${customer.id}, now(), now(), now())
            on conflict (organization_id, wa_id) do update set
              customer_name = coalesce(excluded.customer_name, whatsapp_conversations.customer_name),
              customer_id = coalesce(whatsapp_conversations.customer_id, excluded.customer_id)
            returning id
          `;

          const [inserted] = await sql`
            insert into whatsapp_messages
              (conversation_id, external_message_id, direction, message_type, body, delivery_status, is_read, payload)
            values
              (${conversation.id}, ${message.id}, 'inbound', ${type}, ${body || null}, 'received', false, ${sql.json(message)})
            on conflict (external_message_id) do nothing
            returning id
          `;
          if (inserted) {
            await sql`update whatsapp_conversations set last_message_at=now(), last_inbound_at=now(), updated_at=now() where id=${conversation.id}`;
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
