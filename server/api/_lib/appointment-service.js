const parseTimeWindow=value=>{const match=/^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value||''));if(!match)return null;const start=Number(match[1])*60+Number(match[2]),end=Number(match[3])*60+Number(match[4]);if(end<=start)return null;return {startTime:match[1]+':'+match[2],endTime:match[3]+':'+match[4],durationMinutes:end-start}};
export const isValidAppointmentDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const d = new Date(String(value) + 'T00:00:00.000Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === value;
};

export async function queueAppointmentNotice(tx, { organizationId, orderId, conversationId, phone, eventKey, payload }) {
  if (!phone) return;
  await tx`
    insert into notification_outbox(organization_id,order_id,conversation_id,event_key,recipient_phone,payload)
    values(${organizationId},${orderId},${conversationId},${eventKey},${phone},${tx.json(payload)})
    on conflict(organization_id,event_key,recipient_phone) do nothing
  `;
}

export async function proposeAppointment(tx, { organizationId, orderId, actor, date, timeWindow, userId = null, conversationId = null }) {
  if (!['technician','admin','customer'].includes(actor)) throw Object.assign(new Error('Actor de programación inválido.'),{status:400});
  const window=parseTimeWindow(timeWindow);
  if (!isValidAppointmentDate(date) || new Date(date+'T00:00:00Z').getTime() < new Date(new Date().toISOString().slice(0,10)+'T00:00:00Z').getTime() || !window) throw Object.assign(new Error('Fecha u horario inválido.'),{status:400});
  const [order] = await tx`select id,phone,customer_name,assigned_to from service_orders where id=${orderId} and organization_id=${organizationId} for update`;
  if (!order) throw Object.assign(new Error('Orden no encontrada.'),{status:404});
  if (!order.assigned_to) throw Object.assign(new Error('Asigna un técnico antes de proponer una cita.'),{status:409});
  await tx`select id from users where id=${order.assigned_to} and organization_id=${organizationId} for update`;
  const weekday=new Date(date+'T12:00:00Z').getUTCDay();
  const [working]=await tx`select exists(select 1 from technician_working_hours where organization_id=${organizationId} and user_id=${order.assigned_to} and weekday=${weekday} and active=true and start_time<=${window.startTime}::time and end_time>=${window.endTime}::time) as allowed`;
  if(!working?.allowed)throw Object.assign(new Error('El horario seleccionado está fuera de la jornada laboral del técnico.'),{status:409});
  const [range]=await tx`select (${date}::date+${window.startTime}::time) at time zone 'America/Bogota' as starts_at,(${date}::date+${window.endTime}::time) at time zone 'America/Bogota' as ends_at`;
  if(new Date(range.starts_at).getTime()<=Date.now())throw Object.assign(new Error('No puedes proponer una hora que ya pasó.'),{status:409});
  const [conflict]=await tx`select
   exists(select 1 from technician_schedule_blocks b where b.organization_id=${organizationId} and b.user_id=${order.assigned_to} and b.starts_at<${range.ends_at} and b.ends_at>${range.starts_at}) or
   exists(select 1 from service_orders s where s.organization_id=${organizationId} and s.assigned_to=${order.assigned_to} and s.id<>${orderId} and s.scheduled_at<${range.ends_at} and s.scheduled_at+(${window.durationMinutes}::text||' minutes')::interval>${range.starts_at} and s.status not in ('Cancelada','Cancelado','Completada','Finalizada','Terminado','Pagado')) or
   exists(select 1 from appointment_proposals p where p.organization_id=${organizationId} and p.order_id<>${orderId} and p.state in ('waiting_customer','waiting_technician','confirmed') and coalesce(p.proposed_start_at,(p.proposed_date::date+split_part(p.time_window,'-',1)::time) at time zone 'America/Bogota')<${range.ends_at} and coalesce(p.proposed_end_at,(p.proposed_date::date+split_part(p.time_window,'-',2)::time) at time zone 'America/Bogota')>${range.starts_at}) as occupied`;
  if(conflict?.occupied)throw Object.assign(new Error('Ese horario acaba de ocuparse. Actualiza la disponibilidad y selecciona otro.'),{status:409});
  await tx`update appointment_proposals set state='superseded',updated_at=now() where organization_id=${organizationId} and order_id=${orderId} and state in ('waiting_customer','waiting_technician')`;
  const expiresAt = new Date(Date.now() + 48*60*60*1000);
  const state = actor === 'customer' ? 'waiting_technician' : 'waiting_customer';
  const [proposal] = await tx`
    insert into appointment_proposals(organization_id,order_id,proposed_by,proposed_date,time_window,proposed_start_at,proposed_end_at,timezone,state,
      customer_accepted_at,technician_accepted_at,expires_at,created_by)
    values(${organizationId},${orderId},${actor},${date},${timeWindow},${range.starts_at},${range.ends_at},'America/Bogota',${state},
      ${actor==='customer'?new Date():null},${actor==='technician'?new Date():null},${expiresAt},${userId})
    returning *
  `;
  await tx`insert into order_history(order_id,changed_by,status,event_type,details)
    values(${orderId},${userId},'Pendiente','schedule_proposed',${tx.json({proposal_id:proposal.id,actor,date,time_window:timeWindow,expires_at:expiresAt.toISOString()})})`;
  await queueAppointmentNotice(tx,{organizationId,orderId,conversationId,phone:order.phone,eventKey:'appointment-proposed:'+proposal.id,
    payload:{kind:'appointment_proposed',proposal_id:proposal.id,customer_name:order.customer_name,date,time_window:timeWindow}});
  return proposal;
}

export async function respondAppointment(tx, { organizationId, orderId = null, proposalId, actor, action, userId = null, conversationId = null }) {
  if (!['customer','technician','admin'].includes(actor) || !['accept','reject'].includes(action)) throw Object.assign(new Error('Respuesta de cita inválida.'),{status:400});
  const [proposal] = await tx`select p.*,o.phone,o.customer_name,o.assigned_to from appointment_proposals p
    join service_orders o on o.id=p.order_id and o.organization_id=p.organization_id
    where p.id=${proposalId} and p.organization_id=${organizationId} and (${orderId}::uuid is null or p.order_id=${orderId}) for update of p,o`;
  if (!proposal) throw Object.assign(new Error('Propuesta no encontrada.'),{status:404});
  if (!['waiting_customer','waiting_technician'].includes(proposal.state)) throw Object.assign(new Error('La propuesta ya fue respondida o reemplazada.'),{status:409});
  if (new Date(proposal.expires_at).getTime()<=Date.now()) {
    await tx`update appointment_proposals set state='expired',updated_at=now() where id=${proposal.id}`;
    await tx`insert into order_history(order_id,changed_by,status,event_type,details)
      values(${proposal.order_id},${userId},'Pendiente','schedule_expired',${tx.json({proposal_id:proposal.id})})`;
    return { ...proposal,state:'expired',confirmed:false };
  }
  const expected = proposal.state==='waiting_customer'?'customer':'technician';
  if (actor==='admin' && action==='accept') throw Object.assign(new Error('La aceptación debe realizarla directamente el cliente o el técnico asignado.'),{status:403});
  if (actor!==expected && actor!=='admin') throw Object.assign(new Error('Esta propuesta debe responderla la otra parte.'),{status:403});
  if (action==='reject') {
    await tx`update appointment_proposals set state='needs_admin',responded_at=now(),updated_at=now() where id=${proposal.id}`;
    await tx`insert into order_history(order_id,changed_by,status,event_type,details)
      values(${proposal.order_id},${userId},'Pendiente','schedule_rejected',${tx.json({proposal_id:proposal.id,actor})})`;
    await queueAppointmentNotice(tx,{organizationId,orderId:proposal.order_id,conversationId,phone:proposal.phone,eventKey:'appointment-rejected:'+proposal.id,
      payload:{kind:'appointment_needs_admin',proposal_id:proposal.id,customer_name:proposal.customer_name}});
    return { ...proposal,state:'needs_admin',confirmed:false };
  }
  const stamp = new Date();
  const customerAccepted = actor==='customer' ? stamp : proposal.customer_accepted_at;
  const technicianAccepted = actor==='technician' ? stamp : proposal.technician_accepted_at;
  const confirmed = Boolean(customerAccepted && technicianAccepted);
  const nextState = confirmed?'confirmed':(actor==='customer'?'waiting_technician':'waiting_customer');
  await tx`update appointment_proposals set state=${nextState},
    customer_accepted_at=${customerAccepted},technician_accepted_at=${technicianAccepted},
    responded_at=now(),updated_at=now() where id=${proposal.id}`;
  if (confirmed) {
    await tx`update service_orders set scheduled_at=coalesce(${proposal.proposed_start_at},(${proposal.proposed_date}::date + ${proposal.time_window.split('-')[0]}::time) at time zone 'America/Bogota'),updated_at=now()
      where id=${proposal.order_id} and organization_id=${organizationId}`;
  }
  await tx`insert into order_history(order_id,changed_by,status,event_type,details)
    values(${proposal.order_id},${userId},'Pendiente',${confirmed?'schedule_confirmed':'schedule_accepted'},
      ${tx.json({proposal_id:proposal.id,actor,date:String(proposal.proposed_date).slice(0,10),time_window:proposal.time_window,confirmed})})`;
  await queueAppointmentNotice(tx,{organizationId,orderId:proposal.order_id,conversationId,phone:proposal.phone,
    eventKey:(confirmed?'appointment-confirmed:':'appointment-accepted:')+proposal.id+':'+actor,
    payload:{kind:confirmed?'appointment_confirmed':'appointment_accepted',proposal_id:proposal.id,customer_name:proposal.customer_name,
      date:String(proposal.proposed_date).slice(0,10),time_window:proposal.time_window}});
  return { ...proposal,state:nextState,confirmed };
}

export async function sendMetaMessage({ fetchImpl = fetch, version, phoneNumberId, token, payload }) {
  const response = await fetchImpl('https://graph.facebook.com/' + version + '/' + phoneNumberId + '/messages', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error?.message || 'Meta rechazó la notificación');
  return result;
}

export async function dispatchPendingNotifications(sql, { limit = 10 } = {}) {
  const token=process.env.WHATSAPP_ACCESS_TOKEN, version=process.env.WHATSAPP_API_VERSION;
  if (!token || !version) return {sent:0,skipped:0,reason:'WhatsApp API no configurada'};
  const rows=await sql`select n.*,c.phone_number_id,c.waba_id,w.last_inbound_at,cu.whatsapp_service_consent,coalesce(n.conversation_id,w.id) as resolved_conversation_id
    from notification_outbox n
    left join whatsapp_conversations w on w.organization_id=n.organization_id and (w.id=n.conversation_id or w.related_order_id=n.order_id)
    join whatsapp_business_accounts c on c.organization_id=n.organization_id and c.active=true
    left join customers cu on cu.organization_id=n.organization_id and cu.phone_e164=n.recipient_phone
    where n.status in ('pending','failed') and n.available_at<=now() and n.attempts<5
      and c.phone_number_id is not null
    order by n.created_at asc limit ${limit}`;
  let sent=0,skipped=0;
  for (const row of rows) {
    const withinWindow=row.last_inbound_at && new Date(row.last_inbound_at).getTime()>Date.now()-24*60*60*1000;
    const template=(row.payload?.kind||'').startsWith('appointment_') ? process.env.WHATSAPP_TEMPLATE_SCHEDULE_UPDATE : process.env.WHATSAPP_TEMPLATE_ORDER_UPDATE;
    if (!withinWindow && !(row.whatsapp_service_consent && template)) {
      await sql`update notification_outbox set status='skipped',last_error='Fuera de ventana de 24 horas y sin consentimiento/plantilla aprobada.' where id=${row.id}`;
      skipped++; continue;
    }
    const [claimed]=await sql`update notification_outbox set status='sending',attempts=attempts+1,locked_at=now() where id=${row.id} and status in ('pending','failed') and available_at<=now() and attempts<5 returning id`;
    if (!claimed) continue;
    const p=row.payload||{};
    const textBody=p.kind==='request_received'
      ? 'Refrigeración 360: '+p.customer_name+', recibimos tu solicitud '+p.order_code+'. Nuestro equipo revisará la disponibilidad y te contactará para confirmar la visita.'
      : p.kind==='appointment_proposed'
      ? 'Refrigeración 360: '+p.customer_name+', el técnico propone '+p.date+' ('+p.time_window+'). Responde desde este chat: ACEPTAR o RECHAZAR. Código '+p.proposal_id
      : p.kind==='appointment_confirmed'
      ? 'Refrigeración 360: cita confirmada para '+p.date+' ('+p.time_window+').'
      : p.kind==='appointment_needs_admin'
      ? 'Refrigeración 360: la propuesta no fue aceptada o la asignación cambió. Nuestro equipo revisará la programación.'
      : p.kind==='order_assigned'
      ? 'Refrigeración 360: ya asignamos un técnico a tu solicitud. Te informaremos cuando se confirme la visita.'
      : p.kind==='order_status'
      ? 'Refrigeración 360: el estado de tu solicitud cambió a '+p.status+'.'
      : p.kind==='rental_pickup_reminder'
      ? (p.reminder_kind==='due'?'Refrigeración 360: llegó la hora prevista para recoger la lavadora.':'Refrigeración 360: faltan aproximadamente 10 minutos para recoger la lavadora.')+' Dirección: '+p.address+'.'
      : 'Refrigeración 360: recibimos tu respuesta sobre la programación.';
    const payload=withinWindow
      ? (p.kind==='appointment_proposed'
        ? {messaging_product:'whatsapp',to:row.recipient_phone.replace(/[^0-9]/g,''),type:'interactive',interactive:{type:'button',body:{text:textBody},action:{buttons:[
            {type:'reply',reply:{id:'appointment:accept:'+p.proposal_id,title:'Aceptar'}},
            {type:'reply',reply:{id:'appointment:counter:'+p.proposal_id,title:'Cambiar horario'}},
            {type:'reply',reply:{id:'appointment:reject:'+p.proposal_id,title:'Rechazar'}}
          ]}}}
        : {messaging_product:'whatsapp',to:row.recipient_phone.replace(/[^0-9]/g,''),type:'text',text:{body:textBody}})
      : {messaging_product:'whatsapp',to:row.recipient_phone.replace(/[^0-9]/g,''),type:'template',template:{name:template,language:{code:process.env.WHATSAPP_TEMPLATE_LANGUAGE||'es_CO'},components:[{type:'body',parameters:[{type:'text',text:String(p.customer_name||'cliente')},{type:'text',text:String(p.date||p.status||'actualización')},{type:'text',text:String(p.time_window||'Revisa el seguimiento de tu solicitud')}]}]}};
    try {
      const result=await sendMetaMessage({version,phoneNumberId:row.phone_number_id,token,payload});
      if(row.resolved_conversation_id){
        await sql`insert into whatsapp_messages(conversation_id,external_message_id,direction,message_type,body,delivery_status,payload,sent_at)
          values(${row.resolved_conversation_id},${result.messages?.[0]?.id||null},'outbound',${payload.type},${payload.text?.body||payload.interactive?.body?.text||('Plantilla: '+payload.template?.name)},'sent',${sql.json({source:'notification_outbox',outbox_id:row.id,payload})},now())`;
      }
      await sql`update notification_outbox set status='sent',sent_at=now(),locked_at=null,last_error=null,provider_message_id=${result.messages?.[0]?.id||null} where id=${row.id}`;
      sent++;
    } catch(error) {
      await sql`update notification_outbox set status='failed',locked_at=null,last_error=${String(error.message).slice(0,500)},available_at=now()+make_interval(mins=>least(60,5*attempts)) where id=${row.id}`;
      await sql`insert into notification_incidents(organization_id,outbox_id,event_key,severity,error_code,message,details)
        values(${row.organization_id},${row.id},${row.event_key},case when ${Number(row.attempts||0)+1}>=5 then 'critical' else 'warning' end,
          'WHATSAPP_DELIVERY_FAILED',${String(error.message||'Fallo de envío').slice(0,500)},${sql.json({attempt:Number(row.attempts||0)+1,recipient:row.recipient_phone})})`;
    }
  }
  return {sent,skipped};
}
