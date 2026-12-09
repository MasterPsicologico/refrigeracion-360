import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, admin, only } from '../_lib/auth.js';

export default handler(async (req, res) => {
  await ensureSchema();
  const me = await requireUser(req);
  if (req.method === 'GET') {
    if (!['owner','admin','technician'].includes(me.role)) return res.status(403).json({ error: 'No tienes permisos.' });
    const rows = await db()`
      select o.*, u.full_name as assigned_to_name, b.name as business_name,
        (select max(h.created_at) from order_history h where h.order_id = o.id) as last_activity_at
      from service_orders o
      left join users u on u.id = o.assigned_to
      left join business_profiles b on b.id = o.business_id and b.organization_id = o.organization_id
      where o.organization_id = ${me.organization_id}
        and (${me.role !== 'technician'} or o.assigned_to = ${me.id})
      order by o.created_at desc
    `;
    return res.json({ orders: rows });
  }
  if (!only(req, res, 'POST')) return;
  await admin(me);
  const { customer_name, phone, address, equipment, service_type, description, scheduled_at, quoted_amount, business_id } = req.body || {};
  if (!customer_name || !phone || !address || !description) {
    return res.status(400).json({ error: 'Completa los datos obligatorios.' });
  }
  const sql = db();
  let selectedBusinessId = business_id || null;
  if (selectedBusinessId) {
    const [business] = await sql`
      select id from business_profiles
      where id=${selectedBusinessId} and organization_id=${me.organization_id} and is_active=true
    `;
    if (!business) return res.status(400).json({ error: 'El negocio seleccionado no existe o está inactivo.' });
  } else {
    const [business] = await sql`
      select id from business_profiles
      where organization_id=${me.organization_id} and is_active=true
      order by created_at asc limit 1
    `;
    selectedBusinessId = business?.id || null;
  }
  const [order] = await sql`
    insert into service_orders
      (organization_id,business_id,customer_name,phone,address,equipment,service_type,description,scheduled_at,quoted_amount,created_by)
    values
      (${me.organization_id},${selectedBusinessId},${customer_name},${phone},${address},${equipment || 'Equipo'},${service_type || 'Reparación'},${description},${scheduled_at || null},${Number(quoted_amount) || 0},${me.id})
    returning *
  `;
  await sql`
    insert into order_history(order_id,changed_by,status,event_type,details)
    values(${order.id},${me.id},${order.status},'created',${sql.json({ source: 'admin' })})
  `;
  return res.status(201).json({ order });
});
