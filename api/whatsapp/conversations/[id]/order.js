import { db } from '../../_lib/db.js';
import { ensureSchema } from '../../_lib/schema.js';
import { handler, requireUser, admin, only } from '../../_lib/auth.js';

export default handler(async (req, res) => {
  if (!only(req, res, 'POST')) return;
  await ensureSchema();
  const user = await requireUser(req);
  await admin(user);

  const id = req.query?.id;
  const body = req.body || {};
  const equipment = typeof body.equipment === 'string' ? body.equipment.trim().slice(0,120) : '';
  const serviceType = typeof body.service_type === 'string' ? body.service_type.trim().slice(0,80) : 'Reparación';
  const description = typeof body.description === 'string' ? body.description.trim().slice(0,3000) : '';
  const address = typeof body.address === 'string' ? body.address.trim().slice(0,300) : '';
  const scheduledAt = body.scheduled_at ? new Date(body.scheduled_at) : null;
  const quotedAmount = Number(body.quoted_amount || 0);

  if (!equipment || !description || !address) {
    return res.status(400).json({ error: 'Equipo, descripción de la falla y dirección son obligatorios.' });
  }
  if (scheduledAt && Number.isNaN(scheduledAt.getTime())) {
    return res.status(400).json({ error: 'La fecha programada no es válida.' });
  }
  if (!Number.isFinite(quotedAmount) || quotedAmount < 0 || quotedAmount > 999999999) {
    return res.status(400).json({ error: 'El valor cotizado no es válido.' });
  }

  const sql = db();
  const [conversation] = await sql`
    select c.id, c.organization_id, c.customer_id, c.customer_name, c.phone_e164, c.related_order_id,
      cu.full_name, cu.address as customer_address
    from whatsapp_conversations c
    left join customers cu on cu.id=c.customer_id and cu.organization_id=c.organization_id
    where c.id=${id} and c.organization_id=${user.organization_id}
  `;
  if (!conversation) return res.status(404).json({ error: 'Conversación no encontrada.' });
  if (conversation.related_order_id) return res.status(409).json({ error: 'Esta conversación ya tiene una orden vinculada. Consulta la orden existente antes de crear otra.' });

  const customerName = conversation.full_name || conversation.customer_name || conversation.phone_e164;
  const customerAddress = address || conversation.customer_address || '';
  const [order] = await sql.begin(async tx => {
    const [customer] = await tx`
      insert into customers (organization_id, full_name, phone_e164, address, source, updated_at)
      values (${user.organization_id}, ${customerName}, ${conversation.phone_e164}, ${customerAddress}, 'whatsapp', now())
      on conflict (organization_id, phone_e164) do update
        set full_name=excluded.full_name,
            address=coalesce(excluded.address, customers.address),
            updated_at=now()
      returning id
    `;
    const [created] = await tx`
      insert into service_orders
        (organization_id, customer_id, customer_name, phone, address, equipment, service_type,
         description, scheduled_at, quoted_amount, created_by)
      values
        (${user.organization_id}, ${customer.id}, ${customerName},
         ${conversation.phone_e164}, ${customerAddress}, ${equipment}, ${serviceType},
         ${description}, ${scheduledAt}, ${quotedAmount}, ${user.id})
      returning *
    `;
    await tx`
      insert into order_history(order_id, changed_by, status, event_type, details)
      values(${created.id}, ${user.id}, ${created.status}, 'created',
        ${tx.json({ source: 'whatsapp_inbox', conversation_id: conversation.id })})
    `;
    await tx`
      update whatsapp_conversations
      set related_order_id=${created.id}, customer_id=${customer.id}, updated_at=now()
      where id=${conversation.id} and organization_id=${user.organization_id}
    `;
    return [created];
  });

  return res.status(201).json({ order, message: 'Orden creada y vinculada a la conversación.' });
});
