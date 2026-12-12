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
    select o.id, o.customer_name, o.equipment, o.service_type, o.description, o.status, o.created_at, o.updated_at, o.assigned_to, o.quoted_amount, u.full_name as assigned_to_name, exists(select 1 from technician_service_reviews r where r.order_id=o.id) as review_submitted,
      pp.holder_name as payment_holder_name, pp.nequi_phone as payment_nequi_phone, pp.qr_image_type as payment_qr_type,
      case when pp.qr_image_data is not null and tp.user_id is not null then encode(pp.qr_image_data,'base64') else null end as payment_qr_base64,
      (select p.status from service_payment_records p where p.order_id=o.id limit 1) as payment_status
    from service_orders o left join users u on u.id = o.assigned_to
    left join technician_payment_profiles pp on pp.user_id=o.assigned_to and pp.organization_id=o.organization_id and pp.active=true
    left join technician_profiles tp on tp.user_id=o.assigned_to and tp.organization_id=o.organization_id and tp.relationship_type='ally' and tp.onboarding_status='approved' and tp.profile_visible=true
    where o.tracking_token_hash = ${hash(token)} limit 1
  `;
  if (!order) return res.status(404).json({ error: 'No encontramos una solicitud con ese enlace de seguimiento.' });
  const history = await db()`
    select case when event_type = 'created' then 'Solicitud recibida' when event_type = 'assignment' then 'Técnico asignado: ' || coalesce(details->>'technician_name','pendiente de confirmar') when event_type = 'status' then 'Estado: ' || status when event_type = 'evidence' then 'Evidencia fotográfica adjunta' when event_type = 'schedule_requested' then 'Preferencia de visita: ' || coalesce(details->>'preferred_date','') || ' · ' || coalesce(details->>'preferred_time_window','') else event_type end as status, created_at from order_history where order_id = ${order.id} order by created_at asc
  `;
  const attachments = await db()`select id,file_name,content_type,file_size,source,created_at from order_attachments where order_id = ${order.id} order by created_at desc`;
  res.json({ request: { ...order, can_review: ['Terminado','Pagado'].includes(order.status) && Boolean(order.assigned_to) && !order.review_submitted, code: 'R360-' + order.id.slice(0, 8).toUpperCase(), payment_qr: order.status === 'Terminado' && !order.payment_status && order.payment_qr_base64 && order.payment_holder_name ? `data:${order.payment_qr_type};base64,${order.payment_qr_base64}` : null }, history, attachments });
});
