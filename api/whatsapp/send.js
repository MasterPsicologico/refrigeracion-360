import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, admin, only } from '../_lib/auth.js';

export default handler(async (req, res) => {
  if (!only(req, res, 'POST')) return;
  await ensureSchema();
  const user = await requireUser(req);
  await admin(user);

  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const apiVersion = process.env.WHATSAPP_API_VERSION;
  if (!accessToken || !phoneNumberId || !apiVersion) {
    return res.status(503).json({ error: 'Falta configurar WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID o WHATSAPP_API_VERSION en Vercel.' });
  }
  if (!/^v\d+\.\d+$/.test(apiVersion)) {
    return res.status(503).json({ error: 'WHATSAPP_API_VERSION no tiene un formato válido.' });
  }

  const rawTo = typeof req.body?.to === 'string' ? req.body.to : '';
  const to = rawTo.replace(/[^\d]/g, '');
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  if (!/^\d{8,15}$/.test(to) || !body || body.length > 4096) {
    return res.status(400).json({ error: 'Indica un teléfono internacional válido y un mensaje de 1 a 4096 caracteres.' });
  }

  const sql = db();
  const [conversation] = await sql`
    insert into whatsapp_conversations
      (organization_id, wa_id, phone_e164, last_message_at, updated_at)
    values
      (${user.organization_id}, ${to}, ${'+' + to}, now(), now())
    on conflict (organization_id, wa_id) do update set
      last_message_at = now(), updated_at = now()
    returning id, last_inbound_at
  `;
  if (!conversation.last_inbound_at || Date.now() - new Date(conversation.last_inbound_at).getTime() > 24 * 60 * 60 * 1000) {
    return res.status(409).json({ error: 'La ventana de atención de 24 horas está cerrada. Para contactar al cliente debes utilizar una plantilla aprobada por Meta; este envío de texto libre se ha bloqueado.' });
  }
  const [saved] = await sql`
    insert into whatsapp_messages
      (conversation_id, direction, message_type, body, delivery_status, payload)
    values
      (${conversation.id}, 'outbound', 'text', ${body}, 'sending', ${sql.json({ source: 'admin', user_id: user.id })})
    returning id
  `;

  try {
    const response = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { preview_url: false, body }
      })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const reason = result.error?.message || 'Meta rechazó el envío.';
      await sql`update whatsapp_messages set delivery_status='failed', payload=${sql.json({ source: 'admin', error: reason })} where id=${saved.id}`;
      return res.status(502).json({ error: reason });
    }

    const messageId = result.messages?.[0]?.id || null;
    await sql`
      update whatsapp_messages
      set external_message_id=${messageId}, delivery_status='sent', sent_at=now(),
          payload=${sql.json({ source: 'admin', meta_message_id: messageId })}
      where id=${saved.id}
    `;
    return res.status(200).json({ sent: true, message_id: messageId, conversation_id: conversation.id });
  } catch (error) {
    await sql`update whatsapp_messages set delivery_status='failed' where id=${saved.id}`;
    throw error;
  }
});
