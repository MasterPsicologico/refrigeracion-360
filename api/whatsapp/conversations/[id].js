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
      select id, wa_id, customer_name, phone_e164, status, assigned_to,
        handoff_required, last_message_at, last_inbound_at, assigned_to, customer_id, related_order_id
      from whatsapp_conversations
      where id=${id} and organization_id=${user.organization_id}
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
  const body = req.body || {};
  const updates = {};
  if (Object.prototype.hasOwnProperty.call(body, 'status')) {
    if (!['open','pending','closed'].includes(body.status)) return res.status(400).json({ error: 'Estado de conversación inválido.' });
    updates.status = body.status;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'assigned_to')) {\n    if (body.assigned_to !== null && typeof body.assigned_to !== 'string') return res.status(400).json({ error: 'assigned_to inválido.' });\n    if (body.assigned_to) {\n      const [worker] = await sql`select id from users where id=${body.assigned_to} and organization_id=${user.organization_id} and active=true`;\n      if (!worker) return res.status(400).json({ error: 'El responsable no pertenece a esta empresa o está inactivo.' });\n    }\n    updates.assigned_to = body.assigned_to;\n  }\n  if (Object.prototype.hasOwnProperty.call(body, 'customer')) {\n    const customer = body.customer || {};\n    const name = typeof customer.full_name === 'string' ? customer.full_name.trim().slice(0,120) : '';\n    const phone = typeof customer.phone_e164 === 'string' ? customer.phone_e164.replace(/[^+0-9]/g,'').slice(0,16) : '';\n    if (!name || !/^\\+?[0-9]{8,15}$/.test(phone)) return res.status(400).json({error:'Nombre y teléfono válido son obligatorios para asociar el cliente.'});\n    const [savedCustomer] = await sql`insert into customers (organization_id,full_name,phone_e164,address,updated_at) values (${user.organization_id},${name},${phone},${typeof customer.address==='string'?customer.address.trim().slice(0,300):null},now()) on conflict (organization_id,phone_e164) do update set full_name=excluded.full_name,address=coalesce(excluded.address,customers.address),updated_at=now() returning id`;\n    updates.customer_id = savedCustomer.id;\n  }\n  if (Object.prototype.hasOwnProperty.call(body, 'handoff_required')) {
    if (typeof body.handoff_required !== 'boolean') return res.status(400).json({ error: 'handoff_required debe ser booleano.' });
    updates.handoff_required = body.handoff_required;
  }
  if (body.mark_read === true) {
    await sql`
      update whatsapp_messages set is_read=true, read_by_admin_at=now()
      where conversation_id=${id} and direction='inbound' and is_read=false
    `;
  }
  if (Object.keys(updates).length) {
    const [current] = await sql`
      update whatsapp_conversations
      set status=coalesce(${updates.status ?? null}, status),
          handoff_required=coalesce(${updates.handoff_required ?? null}, handoff_required),\n          assigned_to=case when ${Object.prototype.hasOwnProperty.call(updates,'assigned_to')} then ${updates.assigned_to ?? null}::uuid else assigned_to end,\n          customer_id=coalesce(${updates.customer_id ?? null}, customer_id),\n          last_assigned_at=case when ${Object.prototype.hasOwnProperty.call(updates,'assigned_to')} then now() else last_assigned_at end,
          updated_at=now()
      where id=${id} and organization_id=${user.organization_id}
      returning id, status, handoff_required, assigned_to, customer_id
    `;
    if (!current) return res.status(404).json({ error: 'Conversación no encontrada.' });
    return res.status(200).json({ conversation: current });
  }
  return res.status(200).json({ updated: true });
});
