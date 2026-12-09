import { db } from './db.js';

export async function sendWhatsAppText({ conversationId, to, body, source = 'assistant', metadata = {} }) {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const apiVersion = process.env.WHATSAPP_API_VERSION;
  if (!accessToken || !phoneNumberId || !apiVersion || !/^v\d+\.\d+$/.test(apiVersion)) {
    return { sent: false, reason: 'whatsapp_not_configured' };
  }
  const text = String(body || '').trim().slice(0, 3500);
  if (!text) return { sent: false, reason: 'empty_message' };

  const sql = db();
  const [saved] = await sql`
    insert into whatsapp_messages
      (conversation_id, direction, message_type, body, delivery_status, payload)
    values
      (${conversationId}, 'outbound', 'text', ${text}, 'sending',
       ${sql.json({ source, ...metadata })})
    returning id
  `;
  try {
    const response = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp', recipient_type: 'individual', to,
        type: 'text', text: { preview_url: false, body: text }
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const reason = data.error?.message || 'Meta rechazó el envío.';
      await sql`update whatsapp_messages set delivery_status='failed', payload=${sql.json({ source, error: reason })} where id=${saved.id}`;
      return { sent: false, reason: 'meta_rejected' };
    }
    const messageId = data.messages?.[0]?.id || null;
    await sql`
      update whatsapp_messages set external_message_id=${messageId},
        delivery_status='sent', sent_at=now(),
        payload=${sql.json({ source, meta_message_id: messageId, ...metadata })}
      where id=${saved.id}
    `;
    await sql`update whatsapp_conversations set last_message_at=now(), updated_at=now() where id=${conversationId}`;
    return { sent: true, messageId };
  } catch (error) {
    await sql`update whatsapp_messages set delivery_status='failed' where id=${saved.id}`;
    console.error('WhatsApp outbound message failed:', error.name || 'Error');
    return { sent: false, reason: 'network_error' };
  }
}
