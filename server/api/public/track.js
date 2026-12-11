import { createHash } from 'node:crypto';
import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, only } from '../_lib/auth.js';

const hash = value => createHash('sha256').update(value).digest('hex');
export default handler(async (req, res) => {
  if (!only(req, res, 'GET')) return;
  await ensureSchema();
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  if (token.length < 30 || token.length > 100) return res.status(400).json({ error: 'Código de seguimiento inválido.' });
  const [order] = await db()`
    select o.id, o.customer_name, o.equipment, o.service_type, o.description, o.status, o.quoted_amount, o.created_at, o.updated_at, o.assigned_to, u.full_name as assigned_to_name, exists(select 1 from technician_service_reviews r where r.order_id=o.id) as review_submitted
    from service_orders o left join users u on u.id = o.assigned_to
    where o.tracking_token_hash = ${hash(token)} limit 1
  `;
  if (!order) return res.status(404).json({ error: 'No encontramos una solicitud con ese enlace de seguimiento.' });
  const [paymentProfile] = order.assigned_to ? await db()`
    select account_holder, nequi_phone, (qr_image_data is not null) as has_qr
    from technician_payment_profiles
    where organization_id = (select organization_id from service_orders where id = ${order.id})
      and user_id = ${order.assigned_to}
  ` : [null];
  const history = await db()`
    select case when event_type = 'created' then 'Solicitud recibida' when event_type = 'assignment' then 'Técnico asignado: ' || coalesce(details->>'technician_name','pendiente de confirmar') when event_type = 'status' then 'Estado: ' || status when event_type = 'evidence' then 'Evidencia fotográfica adjunta' else event_type end as status, created_at from order_history where order_id = ${order.id} order by created_at asc
  `;
  const attachments = await db()`select id,file_name,content_type,file_size,source,created_at from order_attachments where order_id = ${order.id} order by created_at desc`;
  res.json({ payment: paymentProfile ? { provider:'Nequi', account_holder:paymentProfile.account_holder, nequi_phone:paymentProfile.nequi_phone, qr_image_url:paymentProfile.has_qr ? '/api/public/payment-qr?token='+encodeURIComponent(token) : null } : null, request: { ...order, can_review: ['Terminado','Pagado'].includes(order.status) && Boolean(order.assigned_to) && !order.review_submitted, code: 'R360-' + order.id.slice(0, 8).toUpperCase() }, history, attachments });
});
