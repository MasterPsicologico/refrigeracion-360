import { createHash } from 'node:crypto';
import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, only } from '../_lib/auth.js';
import { proposeAppointment, respondAppointment, dispatchPendingNotifications } from '../_lib/appointment-service.js';

const hash = value => createHash('sha256').update(value).digest('hex');
export default handler(async (req, res) => {
  await ensureSchema();
  const sql=db();
  if(req.method==='POST'){
    const body=req.body||{};
    const token=typeof body.token==='string'?body.token:'';
    if(token.length<30||token.length>100)return res.status(400).json({error:'Código de seguimiento inválido.'});
    const [order]=await sql`select id,organization_id,phone from service_orders where tracking_token_hash=${hash(token)} limit 1`;
    if(!order)return res.status(404).json({error:'No encontramos una solicitud con ese enlace de seguimiento.'});
    const [conversation]=await sql`select id from whatsapp_conversations where organization_id=${order.organization_id} and related_order_id=${order.id} order by updated_at desc limit 1`;
    let result;
    if(body.action==='respond'){
      result=await sql.begin(tx=>respondAppointment(tx,{organizationId:order.organization_id,orderId:order.id,proposalId:body.proposal_id,actor:'customer',action:body.response,conversationId:conversation?.id||null}));
    }else if(body.action==='propose'){
      result=await sql.begin(tx=>proposeAppointment(tx,{organizationId:order.organization_id,orderId:order.id,actor:'customer',date:body.date,timeWindow:body.time_window,conversationId:conversation?.id||null}));
    }else return res.status(400).json({error:'Acción de programación inválida.'});
    const delivery=await dispatchPendingNotifications(sql);
    return res.json({result,delivery});
  }
  if (!only(req, res, 'GET')) return;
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
  const [appointment] = await db()`select id,proposed_by,proposed_date,time_window,state,expires_at,customer_accepted_at,technician_accepted_at
    from appointment_proposals where organization_id=(select organization_id from service_orders where id=${order.id})
      and order_id=${order.id} order by created_at desc limit 1`;
  res.json({ appointment: appointment||null, request: { ...order, can_review: ['Terminado','Pagado'].includes(order.status) && Boolean(order.assigned_to) && !order.review_submitted, code: 'R360-' + order.id.slice(0, 8).toUpperCase(), payment_qr: order.status === 'Terminado' && !order.payment_status && order.payment_qr_base64 && order.payment_holder_name ? `data:${order.payment_qr_type};base64,${order.payment_qr_base64}` : null }, history, attachments });
});
