import { db } from '../../_lib/db.js';
import { ensureSchema } from '../../_lib/schema.js';
import { handler, requireUser, admin, only } from '../../_lib/auth.js';

export default handler(async (req, res) => {
  await ensureSchema();
  const user = await requireUser(req);
  const sql = db();
  const id = req.query?.id;

  if (req.method === 'GET') {
    await admin(user);
    const [conversation] = await sql`
      select c.id, c.wa_id, c.customer_name, c.phone_e164, c.status, c.assigned_to,
        c.handoff_required, c.business_id, b.name as business_name,
        c.business_route_status, c.business_route_candidates,
        c.last_message_at, c.last_inbound_at
      from whatsapp_conversations c
      left join business_profiles b on b.id=c.business_id and b.organization_id=c.organization_id
      where c.id=${id} and c.organization_id=${user.organization_id}
    `;
    if (!conversation) return res.status(404).json({ error: 'Conversación no encontrada.' });
    const messages = await sql`
      select id, external_message_id, direction, message_type, body,
        delivery_status, is_read, created_at, sent_at, delivered_at, read_at
      from whatsapp_messages
      where conversation_id=${conversation.id}
      order by created_at desc
      limit 100
    `;
    return res.status(200).json({ conversation, messages: messages.reverse() });
  }

  if (!only(req, res, 'PATCH')) return;
  await admin(user);
  const [ownedConversation] = await sql`
    select id from whatsapp_conversations
    where id=${id} and organization_id=${user.organization_id}
  `;
  if (!ownedConversation) return res.status(404).json({ error: 'Conversación no encontrada.' });
  const body = req.body || {};
  const updates = {};
  if (Object.prototype.hasOwnProperty.call(body, 'status')) {
    if (!['open','pending','closed'].includes(body.status)) return res.status(400).json({ error: 'Estado de conversación inválido.' });
    updates.status = body.status;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'handoff_required')) {
    if (typeof body.handoff_required !== 'boolean') return res.status(400).json({ error: 'handoff_required debe ser booleano.' });
    updates.handoff_required = body.handoff_required;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'business_id')) {
    if (body.business_id === null || body.business_id === '') {
      updates.business_id = null;
    } else {
      const [business] = await sql`
        select id from business_profiles
        where id=${body.business_id} and organization_id=${user.organization_id} and is_active=true
      `;
      if (!business) return res.status(400).json({ error: 'El negocio seleccionado no existe o está inactivo.' });
      updates.business_id = business.id;
    }
  }
  if (body.mark_read === true) {
    await sql`
      update whatsapp_messages set is_read=true, read_by_admin_at=now()
      where conversation_id=${id} and direction='inbound' and is_read=false
        and exists (
          select 1 from whatsapp_conversations c
          where c.id=whatsapp_messages.conversation_id and c.organization_id=${user.organization_id}
        )
    `;
  }
  if (Object.keys(updates).length) {
    const [current] = await sql`
      update whatsapp_conversations
      set status=coalesce(${updates.status ?? null}, status),
          handoff_required=coalesce(${updates.handoff_required ?? null}, handoff_required),
          business_id=case when ${Object.prototype.hasOwnProperty.call(updates,'business_id')} then ${updates.business_id ?? null}::uuid else business_id end,
          business_route_status=case when ${Object.prototype.hasOwnProperty.call(updates,'business_id')} then 'manually_assigned' else business_route_status end,
          business_route_candidates=case when ${Object.prototype.hasOwnProperty.call(updates,'business_id')} then '[]'::jsonb else business_route_candidates end,
          updated_at=now()
      where id=${id} and organization_id=${user.organization_id}
      returning id, status, handoff_required, business_id, business_route_status
    `;
    if (!current) return res.status(404).json({ error: 'Conversación no encontrada.' });
    return res.status(200).json({ conversation: current });
  }
  return res.status(200).json({ updated: true });
});
