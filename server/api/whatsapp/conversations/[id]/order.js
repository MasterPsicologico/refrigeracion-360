import { db } from '../../../_lib/db.js';
import { ensureSchema } from '../../../_lib/schema.js';
import { handler, requireUser, only, requirePermission } from '../../../_lib/auth.js';
import {requirePlatformSuperAdmin} from '../../../_lib/platform-access.js';

export default handler(async (req, res) => {
  if (!only(req, res, 'POST')) return;
  await ensureSchema();
  const user = await requireUser(req);
  await requirePlatformSuperAdmin(user);
  await requirePermission(user,'orders.create');

  const id = req.query?.id;
  const body = req.body || {};
  const equipment = typeof body.equipment === 'string' ? body.equipment.trim().slice(0,120) : '';
  const serviceType = typeof body.service_type === 'string' ? body.service_type.trim().slice(0,80) : 'Reparación';
  const description = typeof body.description === 'string' ? body.description.trim().slice(0,3000) : '';
  const address = typeof body.address === 'string' ? body.address.trim().slice(0,300) : '';
  const scheduledAt = body.scheduled_at ? new Date(body.scheduled_at) : null;
  const quotedAmount = Number(body.quoted_amount || 0);
  const assignedTo = typeof body.assigned_to === 'string' && body.assigned_to ? body.assigned_to : null;
  const serviceSlug = typeof body.service_slug === 'string' ? body.service_slug.trim().slice(0,80) : '';

  if (!equipment || !description || !address) {
    return res.status(400).json({ error: 'Equipo, descripción de la falla y dirección son obligatorios.' });
  }
  if (!scheduledAt || Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) {
    return res.status(400).json({ error: 'Selecciona una fecha y hora futura válida para la visita.' });
  }
  if (!Number.isFinite(quotedAmount) || quotedAmount < 0 || quotedAmount > 999999999) {
    return res.status(400).json({ error: 'El valor cotizado no es válido.' });
  }

  const sql = db();
  if (assignedTo && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assignedTo)) return res.status(400).json({ error: 'El identificador del técnico no es válido.' });
  if (assignedTo) {
    const [worker] = await sql`select id from users where id=${assignedTo} and organization_id=${user.organization_id} and active=true and role='technician'`;
    if (!worker) return res.status(400).json({ error: 'El técnico seleccionado no pertenece a esta empresa o está inactivo.' });
  }
  const [service] = serviceSlug ? await sql`select id,slug,name,equipment,service_type from service_catalog where organization_id=${user.organization_id} and slug=${serviceSlug} and active=true and archived=false` : [null];
  if(serviceSlug&&!service)return res.status(400).json({error:'La categoría seleccionada no está activa.'});
  const [conversation] = await sql`
    select c.id, c.organization_id, c.customer_id, c.customer_name, c.phone_e164, c.related_order_id,
      c.service_id, c.service_slug, cu.full_name, cu.address as customer_address
    from whatsapp_conversations c
    left join customers cu on cu.id=c.customer_id and cu.organization_id=c.organization_id
    where c.id=${id} and c.organization_id=${user.organization_id}
  `;
  if (!conversation) return res.status(404).json({ error: 'Conversación no encontrada.' });
  if (conversation.related_order_id) return res.status(409).json({ error: 'Esta conversación ya tiene una orden vinculada. Consulta la orden existente antes de crear otra.' });

  const customerName = conversation.full_name || conversation.customer_name || conversation.phone_e164;
  const customerAddress = address || conversation.customer_address || '';
  const [order] = await sql.begin(async tx => {
    const [lockedConversation] = await tx`
      select related_order_id from whatsapp_conversations
      where id=${conversation.id} and organization_id=${user.organization_id}
      for update
    `;
    if (!lockedConversation) throw Object.assign(new Error('Conversación no encontrada.'), { status: 404 });
    if (lockedConversation.related_order_id) throw Object.assign(new Error('Esta conversación ya tiene una orden vinculada.'), { status: 409 });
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
        (organization_id, customer_id, customer_name, phone, address, city, equipment, service_type,
         description, service_id, service_slug, source_page, scheduled_at, quoted_amount, created_by, assigned_to, assigned_at)
      values
        (${user.organization_id}, ${customer.id}, ${customerName},
         ${conversation.phone_e164}, ${customerAddress}, '', ${service?.equipment||equipment}, ${service?.service_type||serviceType},
         ${description}, ${service?.id||conversation.service_id||null}, ${service?.slug||serviceSlug||conversation.service_slug||null}, 'whatsapp',
         ${scheduledAt}, ${quotedAmount}, ${user.id}, ${assignedTo}, case when ${assignedTo}::uuid is null then null else now() end)
      returning *
    `;
    await tx`
      insert into order_history(order_id, changed_by, status, event_type, details)
      values(${created.id}, ${user.id}, ${created.status}, 'created',
        ${tx.json({ source: 'whatsapp_inbox', conversation_id: conversation.id, service_slug: service?.slug || conversation.service_slug || null, scheduled_at: created.scheduled_at })})
    `;
    if (assignedTo) {
      await tx`
        insert into order_history(order_id, changed_by, status, event_type, details)
        values(${created.id}, ${user.id}, ${created.status}, 'assignment',
          ${tx.json({ from: null, to: assignedTo, source: 'whatsapp_inbox' })})
      `;
    }
    await tx`
      update whatsapp_conversations
      set related_order_id=${created.id}, customer_id=${customer.id}, updated_at=now()
      where id=${conversation.id} and organization_id=${user.organization_id}
    `;
    return [created];
  });

  return res.status(201).json({ order, message: 'Orden creada y vinculada a la conversación.' });
});
