import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, admin, only, requirePermission } from '../_lib/auth.js';
import {requirePlatformSuperAdmin} from '../_lib/platform-access.js';

export default handler(async (req, res) => {
  if (!only(req, res, 'POST')) return;
  await ensureSchema();
  const user = await requireUser(req);
  await requirePlatformSuperAdmin(user);
  await requirePermission(user,'whatsapp.reply');

  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const apiVersion = process.env.WHATSAPP_API_VERSION;
  if (!accessToken || !phoneNumberId || !apiVersion) {
    return res.status(503).json({ error: 'Falta configurar WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID o WHATSAPP_API_VERSION en Vercel.' });
  }
  if (!/^v\d+\.\d+$/.test(apiVersion)) {
    return res.status(503).json({ error: 'WHATSAPP_API_VERSION no tiene un formato válido.' });
  }

  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  if (!body || body.length > 4096) return res.status(400).json({ error: 'El mensaje debe tener entre 1 y 4096 caracteres.' });
  const sql = db();
  const [mappedAccount] = await sql`select id from whatsapp_business_accounts where organization_id=${user.organization_id} and phone_number_id=${phoneNumberId} and active=true`;
  if (!mappedAccount) return res.status(403).json({ error: 'El número de WhatsApp configurado no está asociado a esta empresa. Se bloqueó el envío para evitar mezclar conversaciones entre organizaciones.' });
  let conversation;
  if (typeof req.body?.conversation_id === 'string') {
    [conversation] = await sql`select id, wa_id, last_inbound_at from whatsapp_conversations where id=${req.body.conversation_id} and organization_id=${user.organization_id}`;
  } else {
    const rawTo = typeof req.body?.to === 'string' ? req.body.to : '';
    const toInput = rawTo.replace(/[^\d]/g, '');
    if (!/^\d{8,15}$/.test(toInput)) return res.status(400).json({ error: 'Indica un teléfono internacional válido.' });
    [conversation] = await sql`select id, wa_id, last_inbound_at from whatsapp_conversations where wa_id=${toInput} and organization_id=${user.organization_id}`;
  }
  if (!conversation) return res.status(404).json({ error: 'Conversación no encontrada para esta empresa.' });
  const to = conversation.wa_id;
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
    await sql`update whatsapp_conversations set last_message_at=now(),updated_at=now() where id=${conversation.id}`;
    return res.status(200).json({ sent: true, message_id: messageId, conversation_id: conversation.id });
  } catch (error) {
    await sql`update whatsapp_messages set delivery_status='failed' where id=${saved.id}`;
    throw error;
  }
});
