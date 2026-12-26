import { createHash, randomBytes } from 'node:crypto';
import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, only } from '../_lib/auth.js';
import { queueAppointmentNotice, dispatchPendingNotifications } from '../_lib/appointment-service.js';

const hash = value => createHash('sha256').update(value).digest('hex');
export default handler(async (req, res) => {
  if (!only(req, res, 'POST')) return;
  await ensureSchema();
  const { customer_name, phone, address, city, equipment, service_type, description, service_slug, source_page, preferred_date, preferred_time_window, whatsapp_service_consent } = req.body || {};
  const clean = (value,max=1200) => typeof value === 'string' ? value.trim().slice(0,max) : '';
  const name = clean(customer_name), contact = clean(phone), place = clean(address), town = clean(city,120), slug = clean(service_slug,80);
  const device = clean(equipment), kind = clean(service_type) || 'Reparación', problem = clean(description), preferredDate = clean(preferred_date,10), preferredWindow = clean(preferred_time_window,20);
  const parsedPreferredDate = new Date(preferredDate+'T00:00:00Z');
  const validPreferredDate = /^\d{4}-\d{2}-\d{2}$/.test(preferredDate) && !Number.isNaN(parsedPreferredDate.getTime()) && parsedPreferredDate.toISOString().slice(0,10)===preferredDate;
  if (name.length < 2 || contact.length < 6 || place.length < 5 || town.length < 2 || device.length < 2 || kind.length < 3 || problem.length < 10 || !validPreferredDate || !['08:00-12:00','12:00-16:00','16:00-19:00'].includes(preferredWindow)) {
    return res.status(400).json({ error: 'Revisa los datos: completa nombre, contacto, ciudad, dirección, equipo y una descripción de al menos 10 caracteres.' });
  }
  if ([name, contact, place, device, problem].some(v => v.length > 1200)) {
    return res.status(400).json({ error: 'Uno de los campos supera el límite permitido.' });
  }
  const sql = db();
  const [organization] = await sql`select id from organizations order by created_at asc limit 1`;
  if (!organization) return res.status(503).json({ error: 'El sistema aún no está configurado. Inténtalo más tarde.' });
  const [service] = slug ? await sql`select id,slug,name,equipment,service_type from service_catalog
    where organization_id=${organization.id} and slug=${slug} and active=true and archived=false and landing_enabled=true` : [null];
  if (slug && !service) return res.status(409).json({ error: 'Este servicio no está disponible para nuevas solicitudes.' });
  const phoneE164 = contact.startsWith('+') ? contact.replace(/[^+0-9]/g,'') : '+'+contact.replace(/[^0-9]/g,'');
  const [linkedConversation] = await sql`select id,related_order_id from whatsapp_conversations
    where organization_id=${organization.id}
      and regexp_replace(phone_e164,'[^0-9]','','g')=regexp_replace(${phoneE164},'[^0-9]','','g')
    order by last_message_at desc nulls last limit 1`;
  if (linkedConversation?.related_order_id) {
    return res.status(409).json({ error: 'Ya existe una solicitud vinculada a esta conversación de WhatsApp. Continúa desde el enlace de seguimiento que recibiste allí.' });
  }
  const token = randomBytes(32).toString('base64url');
  const created = await sql.begin(async tx => {
    if (linkedConversation) {
      const [lockedConversation] = await tx`select related_order_id from whatsapp_conversations where id=${linkedConversation.id} and organization_id=${organization.id} for update`;
      if (!lockedConversation || lockedConversation.related_order_id) return null;
    }
    const [customer] = await tx`insert into customers
      (organization_id,full_name,phone_e164,address,source,whatsapp_service_consent,updated_at)
      values(${organization.id},${name},${phoneE164},${place},'web',${whatsapp_service_consent===true},now())
      on conflict(organization_id,phone_e164) do update
        set full_name=excluded.full_name,address=excluded.address,
            whatsapp_service_consent=customers.whatsapp_service_consent or excluded.whatsapp_service_consent,updated_at=now()
      returning id`;
    const [order] = await tx`insert into service_orders
      (organization_id,customer_id,customer_name,phone,address,city,equipment,service_type,description,
       service_id,service_slug,source_page,quoted_amount,status,tracking_token_hash)
      values(${organization.id},${customer.id},${name},${phoneE164},${place},${town},
       ${service?.equipment || device},${service?.service_type || kind},${problem},
       ${service?.id || null},${service?.slug || null},${clean(source_page,160) || null},0,'Pendiente',${hash(token)})
      returning id,status,created_at`;
    await tx`insert into order_history(order_id,changed_by,status,event_type,details)
      values(${order.id},null,${order.status},'created',${tx.json({source:'public',service_slug:service?.slug||null,service_name:service?.name||null,source_page:clean(source_page,160)||null})})`;
    await queueAppointmentNotice(tx,{organizationId:organization.id,orderId:order.id,conversationId:linkedConversation?.id||null,phone:phoneE164,
      eventKey:'request-received:'+order.id,payload:{kind:'request_received',customer_name:name,order_code:'R360-'+order.id.slice(0,8).toUpperCase()}});

    await tx`insert into order_history(order_id,changed_by,status,event_type,details)
      values(${order.id},null,${order.status},'schedule_requested',${tx.json({preferred_date:preferredDate,preferred_time_window:preferredWindow,confirmed:false})})`;
    if (linkedConversation) {
      await tx`update whatsapp_conversations set related_order_id=${order.id},customer_id=${customer.id},
        intake_data=${tx.json({service_slug:service?.slug||slug||null,equipment:device,description:problem,city:town,address:place,customer_name:name,preferred_date:preferredDate,preferred_time_window:preferredWindow})},
        intake_field=null,status='pending',updated_at=now()
        where id=${linkedConversation.id} and organization_id=${organization.id} and related_order_id is null`;
    }
    return order;
  });
  if (!created) return res.status(409).json({ error: 'La conversación de WhatsApp ya tiene una solicitud. Continúa desde el enlace de seguimiento que recibiste.' });
  await dispatchPendingNotifications(sql,{limit:10}).catch(error=>console.error('request notification dispatch:',error));
  res.status(201).json({ request: { id: created.id, code: 'R360-' + created.id.slice(0, 8).toUpperCase(), status: created.status, created_at: created.created_at }, tracking_token: token });
});
