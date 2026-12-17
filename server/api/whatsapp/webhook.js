import { createHmac, timingSafeEqual, randomBytes, createHash } from 'node:crypto';
import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { respondAppointment, proposeAppointment, dispatchPendingNotifications } from '../_lib/appointment-service.js';
import { runWhatsAppAssistant } from '../_lib/ai-assistant.js';

export const config = { api: { bodyParser: false } };

const hashToken = value => createHash('sha256').update(value).digest('hex');
const intakePrompts = {
  equipment: '¿Qué equipo necesitas que revisemos? Indica tipo, marca y modelo si los conoces.',
  description: 'Cuéntame qué falla presenta el equipo y desde cuándo ocurre.',
  city: '¿En qué ciudad o municipio se encuentra el servicio?',
  address: '¿Cuál es la dirección completa donde debemos atenderte?',
  customer_name: '¿A nombre de quién registramos la solicitud?',
  preferred_date: '¿Qué fecha prefieres para la visita? Esta será una preferencia, no una cita confirmada.',
  preferred_time_window: '¿En qué franja horaria prefieres la visita? Por ejemplo, mañana o tarde.'
};
const intakeFields = Object.keys(intakePrompts);

async function readRawBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) throw Object.assign(new Error('Webhook demasiado grande.'), { status: 413 });
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export function validSignature(raw, signature) {
  const secret = process.env.META_APP_SECRET;
  if (!secret || !signature || !signature.startsWith('sha256=')) return false;
  const expected = Buffer.from('sha256=' + createHmac('sha256', secret).update(raw).digest('hex'));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export function interactiveReplyId(message) {
  if (message.type !== 'interactive') return '';
  return message.interactive?.list_reply?.id || message.interactive?.button_reply?.id || '';
}

async function sendBotMessage(sql, conversationId, phone, phoneId, version, token, message) {
  const [saved] = await sql`insert into whatsapp_messages(conversation_id,direction,message_type,body,delivery_status,payload)
    values(${conversationId},'outbound',${message.type||'text'},${message.text?.body||message.interactive?.body?.text||'Menú de servicios'},'sending',${sql.json({source:'service_catalog_bot',message})}) returning id`;
  try {
    const response = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
      method:'POST', headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
      body:JSON.stringify({messaging_product:'whatsapp',to:phone,type:message.type||'text',[message.type||'text']:message[message.type||'text']})
    });
    const result=await response.json().catch(()=>({}));
    if(!response.ok) {
      await sql`update whatsapp_messages set delivery_status='failed',payload=${sql.json({source:'service_catalog_bot',error:result.error?.message||'Meta rechazó el mensaje.'})} where id=${saved.id}`;
      throw new Error(result.error?.message||'Meta rechazó el mensaje del catálogo.');
    }
    const messageId=result.messages?.[0]?.id||null;
    await sql`update whatsapp_messages set external_message_id=${messageId},delivery_status='sent',sent_at=now() where id=${saved.id}`;
    await sql`update whatsapp_conversations set last_message_at=now(),updated_at=now() where id=${conversationId}`;
  } catch(error) {
    await sql`update whatsapp_messages set delivery_status='failed' where id=${saved.id}`;
    throw error;
  }
}

async function sendServiceMenu(sql, conversationId, phone, phoneId, version, token, services) {
  const rows=services.slice(0,10).map(service=>({id:'service:'+service.slug,title:String(service.short_name||service.name).slice(0,24),description:String(service.description||'Solicitar este servicio').slice(0,72)}));
  if(!rows.length)return;
  const interactive={type:'list',body:{text:'¡Hola! 👋 Gracias por contactar a Refrigeración 360. Selecciona el servicio que necesitas para clasificar tu solicitud y atenderte mejor.'},footer:{text:'Refrigeración 360 · Atención nacional'},action:{button:'Ver servicios',sections:[{title:'Servicios disponibles',rows}]}};
  await sendBotMessage(sql,conversationId,phone,phoneId,version,token,{type:'interactive',interactive});
}

export function messageText(message) {
  if (message.type === 'text') return message.text?.body || '';
  if (message.type === 'button') return message.button?.text || '';
  if (message.type === 'interactive') {
    return message.interactive?.button_reply?.title ||
      message.interactive?.list_reply?.title || '';
  }
  return message.image?.caption || message.video?.caption ||
    message.document?.caption || '';
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const mode = req.query?.['hub.mode'];
    const token = req.query?.['hub.verify_token'];
    const challenge = req.query?.['hub.challenge'];
    if (mode === 'subscribe' && token && token === process.env.WHATSAPP_VERIFY_TOKEN) {
      res.setHeader('Content-Type', 'text/plain');
      return res.status(200).send(String(challenge || ''));
    }
    return res.status(403).send('Forbidden');
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  try {
    const raw = await readRawBody(req);
    if (!validSignature(raw, req.headers['x-hub-signature-256'])) {
      return res.status(401).json({ error: 'Firma de Meta no válida.' });
    }

    const event = JSON.parse(raw.toString('utf8'));
    if (event.object !== 'whatsapp_business_account') {
      return res.status(200).json({ received: true, ignored: true });
    }

    await ensureSchema();
    const sql = db();
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const version = process.env.WHATSAPP_API_VERSION;

    for (const entry of event.entry || []) {
      for (const change of entry.changes || []) {
        if (change.field !== 'messages') continue;
        const value = change.value || {};
        const phoneNumberId = String(value.metadata?.phone_number_id || '');
        const phoneId = phoneNumberId;
        const wabaId = String(entry.id || '');
        if (!phoneNumberId || !wabaId) continue;

        // Resolve every event from Meta's own metadata; never guess an organization.
        const [account] = await sql`
          select organization_id
          from whatsapp_business_accounts
          where phone_number_id=${phoneNumberId}
            and waba_id=${wabaId}
            and active=true
        `;
        if (!account) {
          console.warn('WhatsApp webhook ignored: no active organization mapping for phone_number_id/WABA', phoneNumberId, wabaId);
          continue;
        }

        for (const status of value.statuses || []) {
          const stamp = status.timestamp ? new Date(Number(status.timestamp) * 1000) : new Date();
          if (status.status === 'delivered') await sql`update notification_outbox set delivered_at=${stamp} where provider_message_id=${status.id} and organization_id=${account.organization_id}`;
          else if (status.status === 'read') await sql`update notification_outbox set read_at=${stamp},delivered_at=coalesce(delivered_at,${stamp}) where provider_message_id=${status.id} and organization_id=${account.organization_id}`;
          else if (status.status === 'failed') {
            await sql`update notification_outbox set status='failed',last_error=${String(status.errors?.[0]?.title||status.errors?.[0]?.message||'Meta reportó fallo de entrega').slice(0,500)},available_at=now()+interval '5 minutes'
              where provider_message_id=${status.id} and organization_id=${account.organization_id}`;
          }
          if (status.status === 'delivered') {
            await sql`update whatsapp_messages set delivery_status='delivered', delivered_at=${stamp} where external_message_id=${status.id} and exists (select 1 from whatsapp_conversations c where c.id=whatsapp_messages.conversation_id and c.organization_id=${account.organization_id})`;
          } else if (status.status === 'read') {
            await sql`update whatsapp_messages set delivery_status='read', read_at=${stamp}, delivered_at=coalesce(delivered_at,${stamp}) where external_message_id=${status.id} and exists (select 1 from whatsapp_conversations c where c.id=whatsapp_messages.conversation_id and c.organization_id=${account.organization_id})`;
          } else if (status.status === 'sent' || status.status === 'failed') {
            await sql`update whatsapp_messages set delivery_status=${status.status} where external_message_id=${status.id} and exists (select 1 from whatsapp_conversations c where c.id=whatsapp_messages.conversation_id and c.organization_id=${account.organization_id})`;
          }
        }

        for (const message of value.messages || []) {
          const waId = String(message.from || '');
          if (!/^\d{8,15}$/.test(waId) || !message.id) continue;
          const contact = (value.contacts || []).find(item => item.wa_id === waId);
          const customerName = contact?.profile?.name || null;
          const phone = '+' + waId;
          const [customer] = await sql`
            insert into customers (organization_id, full_name, phone_e164, source, updated_at)
            values (${account.organization_id}, ${customerName || phone}, ${phone}, 'whatsapp', now())
            on conflict (organization_id, phone_e164) do update
              set full_name=case when customers.full_name=customers.phone_e164 and excluded.full_name<>excluded.phone_e164 then excluded.full_name else customers.full_name end,
                  updated_at=now()
            returning id
          `;
          const body = messageText(message).slice(0, 10000);
          const type = String(message.type || 'unknown').slice(0, 40);

          const [conversation] = await sql`
            insert into whatsapp_conversations
              (organization_id, wa_id, customer_name, phone_e164, customer_id, last_message_at, last_inbound_at, updated_at)
            values
              (${account.organization_id}, ${waId}, ${customerName}, ${phone}, ${customer.id}, now(), now(), now())
            on conflict (organization_id, wa_id) do update set
              customer_name = coalesce(excluded.customer_name, whatsapp_conversations.customer_name),
              customer_id = coalesce(whatsapp_conversations.customer_id, excluded.customer_id)
            returning id, service_id, service_slug, service_menu_sent_at, related_order_id
          `;

          if (!conversation.related_order_id) {
            const [recentOrder] = await sql`select o.id,o.customer_id,o.service_slug
              from service_orders o
              where o.organization_id=${account.organization_id}
                and regexp_replace(o.phone,'[^0-9]','','g')=regexp_replace(${phone},'[^0-9]','','g')
                and o.status='Pendiente' and o.created_at>now()-interval '2 hours'
                and not exists(select 1 from whatsapp_conversations linked where linked.related_order_id=o.id)
              order by o.created_at desc limit 1`;
            if (recentOrder) {
              await sql`update whatsapp_conversations set related_order_id=${recentOrder.id},
                customer_id=coalesce(customer_id,${recentOrder.customer_id}),
                service_slug=coalesce(service_slug,${recentOrder.service_slug}),updated_at=now()
                where id=${conversation.id} and organization_id=${account.organization_id} and related_order_id is null`;
            }
          }

          const [inserted] = await sql`
            insert into whatsapp_messages
              (conversation_id, external_message_id, direction, message_type, body, delivery_status, is_read, payload)
            values
              (${conversation.id}, ${message.id}, 'inbound', ${type}, ${body || null}, 'received', false, ${sql.json(message)})
            on conflict (external_message_id) do nothing
            returning id
          `;
          if (inserted) {
            await sql`update whatsapp_conversations set last_message_at=now(), last_inbound_at=now(), updated_at=now() where id=${conversation.id}`;
            const selectedReply = interactiveReplyId(message);
            if (selectedReply.startsWith('service:')) {
              const slug = selectedReply.slice(8).slice(0,80);
              const [service] = await sql`select id,slug,name,equipment,service_type from service_catalog
                where organization_id=${account.organization_id} and slug=${slug}
                  and active=true and archived=false and whatsapp_enabled=true`;
              if (service) {
                await sql`update whatsapp_conversations
                  set service_id=${service.id},service_slug=${service.slug},
                      intake_data=jsonb_build_object('service_slug',${service.slug}),
                      intake_field='equipment', 
                      handoff_required=false, updated_at=now()
                  where id=${conversation.id} and organization_id=${account.organization_id}`;
                try {
                  await sendBotMessage(sql,conversation.id,waId,phoneId,version,token,{type:'text',text:{body:'Perfecto. Te ayudaré a registrar '+service.name+'. '+intakePrompts.equipment+'\n\nPuedes escribir “asesor” en cualquier momento para hablar con una persona.'}});
                } catch(error) { console.warn('WhatsApp intake prompt failed:',error.message); }
              }
            } else {
              const [state] = await sql`select service_slug,service_id,related_order_id,intake_data,intake_field
                from whatsapp_conversations where id=${conversation.id} and organization_id=${account.organization_id}`;
              const incoming = messageText(message).trim().slice(0,3000);
              if (/^ACEPTO NOTIFICACIONES$/i.test(incoming)) {
                await sql`update customers set whatsapp_service_consent=true,updated_at=now()
                  where organization_id=${account.organization_id} and phone_e164=${phone}`;
                try { await sendBotMessage(sql,conversation.id,waId,phoneId,version,token,{type:'text',text:{body:'Gracias. Registramos tu consentimiento para recibir actualizaciones operativas de tus solicitudes por WhatsApp. Puedes escribir BAJA NOTIFICACIONES cuando quieras.'}}); } catch(error) { console.warn('Consent confirmation failed:',error.message); }
              } else if (/^BAJA NOTIFICACIONES$/i.test(incoming)) {
                await sql`update customers set whatsapp_service_consent=false,updated_at=now()
                  where organization_id=${account.organization_id} and phone_e164=${phone}`;
                try { await sendBotMessage(sql,conversation.id,waId,phoneId,version,token,{type:'text',text:{body:'Listo. Desactivamos las notificaciones proactivas por WhatsApp. Puedes seguir escribiéndonos cuando necesites atención.'}}); } catch(error) { console.warn('Consent opt-out confirmation failed:',error.message); }
              } else if (state?.related_order_id && selectedReply.startsWith('appointment:')) {
                const [,action,proposalId]=selectedReply.split(':');
                if(action==='counter'){
                  try { await sendBotMessage(sql,conversation.id,waId,phoneId,version,token,{type:'text',text:{body:'Escribe PROPONER seguido de la fecha y franja, por ejemplo: PROPONER 2026-12-18 08:00-12:00. Tu propuesta no quedará confirmada hasta que el técnico la acepte.'}}); } catch(error) { console.warn('Counterproposal instructions failed:',error.message); }
                } else if(['accept','reject'].includes(action) && proposalId){
                  const result=await sql.begin(tx=>respondAppointment(tx,{organizationId:account.organization_id,orderId:state.related_order_id,proposalId,actor:'customer',action,conversationId:conversation.id}));
                  await dispatchPendingNotifications(sql);
                  const reply=result.confirmed?'¡Perfecto! La cita quedó confirmada por ambas partes.':result.state==='needs_admin'?'Gracias por avisarnos. El equipo revisará otra fecha y te contactará.':'Recibimos tu aceptación. Falta la confirmación final del técnico.';
                  try { await sendBotMessage(sql,conversation.id,waId,phoneId,version,token,{type:'text',text:{body:reply}}); } catch(error) { console.warn('Interactive appointment response failed:',error.message); }
                }
              } else if (state?.related_order_id && /^(ACEPTAR|RECHAZAR)$/i.test(incoming)) {
                const [pendingProposal]=await sql`select id from appointment_proposals where organization_id=${account.organization_id}
                  and order_id=${state.related_order_id} and state='waiting_customer' and expires_at>now()
                  order by created_at desc limit 1`;
                if (!pendingProposal) {
                  try { await sendBotMessage(sql,conversation.id,waId,phoneId,version,token,{type:'text',text:{body:'No encontramos una propuesta de cita vigente. El equipo debe enviarte una nueva propuesta.'}}); } catch(error) { console.warn('No pending appointment reply failed:',error.message); }
                } else {
                  const result=await sql.begin(tx=>respondAppointment(tx,{organizationId:account.organization_id,orderId:state.related_order_id,proposalId:pendingProposal.id,actor:'customer',action:/^ACEPTAR$/i.test(incoming)?'accept':'reject',conversationId:conversation.id}));
                  await dispatchPendingNotifications(sql);
                  const reply=result.confirmed?'¡Perfecto! La cita quedó confirmada por ambas partes.':result.state==='needs_admin'?'Gracias por avisarnos. El equipo revisará otra fecha y te contactará.':'Recibimos tu aceptación. Falta la confirmación final del técnico.';
                  try { await sendBotMessage(sql,conversation.id,waId,phoneId,version,token,{type:'text',text:{body:reply}}); } catch(error) { console.warn('Appointment response confirmation failed:',error.message); }
                }
              } else if (state?.related_order_id && /^PROPONER\s+\d{4}-\d{2}-\d{2}\s+(08:00-12:00|12:00-16:00|16:00-19:00)$/i.test(incoming)) {
                const match=incoming.match(/^PROPONER\s+(\d{4}-\d{2}-\d{2})\s+(08:00-12:00|12:00-16:00|16:00-19:00)$/i);
                const proposal=await sql.begin(tx=>proposeAppointment(tx,{organizationId:account.organization_id,orderId:state.related_order_id,actor:'customer',date:match[1],timeWindow:match[2],conversationId:conversation.id}));
                try { await sendBotMessage(sql,conversation.id,waId,phoneId,version,token,{type:'text',text:{body:'Registramos tu propuesta de visita para '+match[1]+' ('+match[2]+'). Todavía no está confirmada; el técnico debe aceptarla.'}}); } catch(error) { console.warn('Customer counterproposal reply failed:',error.message); }
              } else if (/^(asesor|humano|persona|agente)$/i.test(incoming)) {
                await sql`update whatsapp_conversations set handoff_required=true,status='pending',updated_at=now()
                  where id=${conversation.id} and organization_id=${account.organization_id}`;
                try { await sendBotMessage(sql,conversation.id,waId,phoneId,version,token,{type:'text',text:{body:'Claro. He solicitado que una persona del equipo continúe tu atención. Conservamos la información que ya compartiste.'}}); }
                catch(error) { console.warn('WhatsApp handoff reply failed:',error.message); }
              } else if (state?.related_order_id) {
                let reply = 'Tu solicitud ya está registrada. Puedes consultar su estado desde el enlace de seguimiento que te enviamos. Si necesitas cambiar algún dato, escribe “asesor”.';
                try {
                  const [order] = await sql`select id,status,equipment,service_type,description,scheduled_at,created_at
                    from service_orders where id=${state.related_order_id} and organization_id=${account.organization_id}`;
                  if (order && incoming) {
                    const aiTurn = await runWhatsAppAssistant({
                      sql,organizationId:account.organization_id,conversationId:conversation.id,incoming,
                      currentData:{service_slug:state.service_slug || null,operational_context:{
                        order_code:'R360-'+String(order.id).slice(0,8).toUpperCase(),
                        status:order.status,equipment:order.equipment,service_type:order.service_type,
                        description:order.description,scheduled_at:order.scheduled_at
                      }}
                    });
                    reply = aiTurn.reply;
                    if (aiTurn.handoff) {
                      await sql`update whatsapp_conversations set handoff_required=true,status='pending',updated_at=now()
                        where id=${conversation.id} and organization_id=${account.organization_id}`;
                    }
                  }
                } catch(error) { console.warn('WhatsApp AI order-context reply failed:',error.message); }
                try { await sendBotMessage(sql,conversation.id,waId,phoneId,version,token,{type:'text',text:{body:reply}}); }
                catch(error) { console.warn('WhatsApp existing order reply failed:',error.message); }
              } else if (state?.service_slug && incoming) {
                const data = state.intake_data && typeof state.intake_data === 'object' ? {...state.intake_data} : {service_slug:state.service_slug};
                let aiTurn = null;
                try {
                  aiTurn = await runWhatsAppAssistant({sql,organizationId:account.organization_id,conversationId:conversation.id,incoming,currentData:data});
                  Object.assign(data,aiTurn.extracted);
                  if (aiTurn?.handoff) {
                    await sql`update whatsapp_conversations set handoff_required=true,status='pending',updated_at=now()
                      where id=${conversation.id} and organization_id=${account.organization_id}`;
                    await sendBotMessage(sql,conversation.id,waId,phoneId,version,token,{type:'text',text:{body:aiTurn.reply}});
                    continue;
                  }
                } catch(error) {
                  console.warn('WhatsApp AI assistant unavailable; using deterministic intake:',error.message);
                }
                const field = intakeFields.find(key => !String(data[key] || '').trim());
                if (['address','customer_name'].includes(state.intake_field) && !aiTurn?.extracted?.[state.intake_field]) data[state.intake_field] = incoming;
                 else if (field && (!aiTurn || Object.keys(aiTurn.extracted).length === 0)) data[field] = incoming;
                const nextField = intakeFields.find(key => !String(data[key] || '').trim());
                if (nextField) {
                  await sql`update whatsapp_conversations set intake_data=${sql.json(data)},intake_field=${nextField},updated_at=now()
                    where id=${conversation.id} and organization_id=${account.organization_id}`;
                  try { await sendBotMessage(sql,conversation.id,waId,phoneId,version,token,{type:'text',text:{body:aiTurn?.reply || intakePrompts[nextField]}}); }
                  catch(error) { console.warn('WhatsApp next intake prompt failed:',error.message); }
                } else {
                  const [service] = await sql`select id,slug,equipment,service_type from service_catalog
                    where organization_id=${account.organization_id} and slug=${state.service_slug} and active=true and archived=false`;
                  if (!service) throw new Error('El servicio seleccionado ya no está disponible.');
                  const trackingToken = randomBytes(32).toString('base64url');
                  const created = await sql.begin(async tx => {
                    const [locked] = await tx`select related_order_id from whatsapp_conversations where id=${conversation.id} and organization_id=${account.organization_id} for update`;
                    if (!locked || locked.related_order_id) return null;
                    const [customer] = await tx`insert into customers
                      (organization_id,full_name,phone_e164,address,source,updated_at)
                      values(${account.organization_id},${data.customer_name},${phone},${data.address},'whatsapp',now())
                      on conflict(organization_id,phone_e164) do update set full_name=excluded.full_name,address=excluded.address,updated_at=now()
                      returning id`;
                    const [order] = await tx`insert into service_orders
                      (organization_id,customer_id,customer_name,phone,address,city,equipment,service_type,description,
                       service_id,service_slug,source_page,quoted_amount,status,tracking_token_hash)
                      values(${account.organization_id},${customer.id},${data.customer_name},${phone},${data.address},${data.city},
                       ${service.equipment},${service.service_type},${data.description},${service.id},${service.slug},
                       'whatsapp',0,'Pendiente',${hashToken(trackingToken)}) returning id,status,created_at`;
                    await tx`insert into order_history(order_id,changed_by,status,event_type,details)
                      values(${order.id},null,${order.status},'created',${tx.json({source:'whatsapp',service_slug:service.slug,preferred_date:data.preferred_date,preferred_time_window:data.preferred_time_window})})`;
                    await tx`insert into order_history(order_id,changed_by,status,event_type,details)
                      values(${order.id},null,${order.status},'schedule_requested',${tx.json({preferred_date:data.preferred_date,preferred_time_window:data.preferred_time_window,confirmed:false})})`;
                    await tx`update whatsapp_conversations set related_order_id=${order.id},intake_data=${tx.json(data)},intake_field=null,
                      customer_id=${customer.id},status='pending',updated_at=now()
                      where id=${conversation.id} and organization_id=${account.organization_id} and related_order_id is null`;
                    return order;
                  });
                  if (!created) {
                    try { await sendBotMessage(sql,conversation.id,waId,phoneId,version,token,{type:'text',text:{body:'Tu solicitud ya estaba registrada. Revisa el enlace de seguimiento que te enviamos anteriormente.'}}); }
                    catch(error) { console.warn('WhatsApp duplicate order reply failed:',error.message); }
                  } else {
                  const host = process.env.PUBLIC_APP_URL || (process.env.VERCEL_URL ? 'https://'+process.env.VERCEL_URL : '');
                  if (!host) throw new Error('Falta PUBLIC_APP_URL o VERCEL_URL para generar el seguimiento.');
                  const trackingUrl = host.replace(/\/$/,'')+'/?seguimiento='+encodeURIComponent(trackingToken);
                  try {
                    await sendBotMessage(sql,conversation.id,waId,phoneId,version,token,{type:'text',text:{body:'¡Listo, '+data.customer_name+'! Tu solicitud quedó registrada con el código R360-'+created.id.slice(0,8).toUpperCase()+'. La fecha y franja que indicaste son preferencias; el equipo confirmará la cita cuando exista acuerdo. Sigue el avance aquí: '+trackingUrl+'\n\nSi deseas atención humana, escribe “asesor”.'}});
                  } catch(error) { console.warn('WhatsApp tracking link delivery failed:',error.message); }
                  }
                }
              } else if (!state?.service_slug && !state?.related_order_id && incoming && !selectedReply.startsWith('service:')) {
                let firstTurn = null;
                try {
                  firstTurn = await runWhatsAppAssistant({sql,organizationId:account.organization_id,conversationId:conversation.id,incoming,currentData:{}});
                  const aiTurn = firstTurn;
                  if (aiTurn.handoff) {
                    await sql`update whatsapp_conversations set handoff_required=true,status='pending',updated_at=now()
                      where id=${conversation.id} and organization_id=${account.organization_id}`;
                  }
                  if (aiTurn.service_slug) {
                    const [service] = await sql`select id,slug,name from service_catalog
                      where organization_id=${account.organization_id} and slug=${aiTurn.service_slug}
                        and active=true and archived=false and whatsapp_enabled=true`;
                    if (service) {
                      await sql`update whatsapp_conversations set service_id=${service.id},service_slug=${service.slug},
                        intake_data=${sql.json({...aiTurn.data,service_slug:service.slug})},
                        intake_field=${aiTurn.next_field},updated_at=now()
                        where id=${conversation.id} and organization_id=${account.organization_id}`;
                    }
                  }
                  await sendBotMessage(sql,conversation.id,waId,phoneId,version,token,{type:'text',text:{body:aiTurn.reply}});
                  if (aiTurn.handoff) continue;
                } catch(error) {
                  console.warn('WhatsApp AI first-turn failed; preserving service menu fallback:',error.message);
                }
                if (!firstTurn?.service_slug && !conversation.service_menu_sent_at && token && phoneId && version && /^v\d+\.\d+$/.test(version)) {
                  const [claim] = await sql`update whatsapp_conversations set service_menu_sent_at=now()
                    where id=${conversation.id} and service_menu_sent_at is null returning id`;
                  if (claim) {
                    const services = await sql`select slug,name,short_name,description from service_catalog
                      where organization_id=${account.organization_id} and active=true and archived=false and whatsapp_enabled=true
                      order by sort_order,name limit 10`;
                    try { await sendServiceMenu(sql,conversation.id,waId,phoneId,version,token,services); }
                    catch(error) { await sql`update whatsapp_conversations set service_menu_sent_at=null where id=${conversation.id}`; console.warn('WhatsApp service menu failed:',error.message); }
                  }
                }
              } else if (!state?.service_slug && !state?.related_order_id && !conversation.service_menu_sent_at && token && phoneId && version && /^v\d+\.\d+$/.test(version)) {
                const [claim] = await sql`update whatsapp_conversations set service_menu_sent_at=now()
                  where id=${conversation.id} and service_menu_sent_at is null returning id`;
                if (claim) {
                  const services = await sql`select slug,name,short_name,description from service_catalog
                    where organization_id=${account.organization_id} and active=true and archived=false and whatsapp_enabled=true
                    order by sort_order,name limit 10`;
                  try { await sendServiceMenu(sql,conversation.id,waId,phoneId,version,token,services); }
                  catch(error) { await sql`update whatsapp_conversations set service_menu_sent_at=null where id=${conversation.id}`; console.warn('WhatsApp service menu failed:',error.message); }
                }
              }
            }
          }
        }
      }
    }

    return res.status(200).json({ received: true });
  } catch (error) {
    console.error('WhatsApp webhook error:', error);
    return res.status(error.status || 500).json({ error: error.message || 'No se pudo procesar el webhook.' });
  }
}
