import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, admin, only, requirePermission } from '../_lib/auth.js';

export default handler(async (req, res) => {
  await ensureSchema();
  const me = await requireUser(req);
  if (req.method === 'GET') {
    await requirePermission(me,'orders.view');
    const rows = await db()`
      select o.*, u.full_name as assigned_to_name, sc.name as service_name, sc.color as service_color, sc.icon as service_icon,
        (select max(h.created_at) from order_history h where h.order_id = o.id) as last_activity_at
      from service_orders o
      left join users u on u.id = o.assigned_to
      left join service_catalog sc on sc.organization_id = o.organization_id
        and (sc.id = o.service_id or (o.service_id is null and sc.slug = o.service_slug))
      where o.organization_id = ${me.organization_id}
        and (${me.role !== 'technician'} or o.assigned_to = ${me.id})
      order by o.created_at desc
    `;
    return res.json({ orders: rows });
  }
  if (!only(req, res, 'POST')) return;
  await requirePermission(me,'orders.create');
  const { customer_name, phone, address, city, equipment, service_type, description, scheduled_at, quoted_amount, service_slug } = req.body || {};
  if (!customer_name || !phone || !address || !description) {
    return res.status(400).json({ error: 'Completa los datos obligatorios.' });
  }
  const [service] = service_slug ? await db()`select id,slug,equipment,service_type from service_catalog where organization_id=${me.organization_id} and slug=${service_slug} and active=true and archived=false` : [null];
  if(service_slug&&!service)return res.status(400).json({error:'La categoría seleccionada no está activa.'});
  const [order] = await db()`
    insert into service_orders
      (organization_id,customer_name,phone,address,city,equipment,service_type,description,service_id,service_slug,source_page,scheduled_at,quoted_amount,created_by)
    values
      (${me.organization_id},${customer_name},${phone},${address},${city||''},${service?.equipment||equipment||'Equipo'},${service?.service_type||service_type||'Reparación'},${description},${service?.id||null},${service?.slug||null},'admin',null,${Number(quoted_amount) || 0},${me.id})
    returning *
  `;
  await db()`
    insert into order_history(order_id,changed_by,status,event_type,details)
    values(${order.id},${me.id},${order.status},'created',${db().json({ source: 'admin', service_slug: service?.slug || null })})
  `;
  if(scheduled_at){
    await db()`
      insert into order_history(order_id,changed_by,status,event_type,details)
      values(${order.id},${me.id},${order.status},'schedule_requested',${db().json({preferred_datetime:scheduled_at,confirmed:false,source:'admin'})})
    `;
  }
  return res.status(201).json({ order });
});
