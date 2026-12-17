import webpush from 'web-push';
import {sendMetaMessage} from './appointment-service.js';

const configurePush=()=>{
 if(!process.env.VAPID_PUBLIC_KEY||!process.env.VAPID_PRIVATE_KEY)return false;
 webpush.setVapidDetails(process.env.VAPID_SUBJECT||'mailto:soporte@refrigeracion360.app',process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);
 return true;
};
const toText=row=>{
 const p=row.payload||{};
 return 'Refrigeración 360 · '+String(p.title||'Actualización del alquiler')+'. '+String(p.body||'Consulta el estado de tu alquiler en la aplicación.');
};
export async function dispatchRentalNotificationOutbox(sql,{limit=40}={}){
 const rows=await sql`select * from rental_notification_outbox where status in ('pending','failed') and available_at<=now() and attempts<5 order by created_at asc limit ${limit}`;
 let sent=0,skipped=0,failed=0;
 for(const row of rows){
  const [claimed]=await sql`update rental_notification_outbox set status='sending',attempts=attempts+1,locked_at=now() where id=${row.id} and status in ('pending','failed') and attempts<5 returning id`;
  if(!claimed)continue;
  try{
   if(row.channel==='push'){
    if(!configurePush())throw Object.assign(new Error('VAPID no está configurado.'),{permanent:true});
    const subscriptions=await sql`select id,endpoint,p256dh,auth from rental_push_subscriptions where user_id=${row.recipient_user_id} and rental_business_id=${row.rental_business_id} and active=true`;
    if(!subscriptions.length){
     await sql`update rental_notification_outbox set status='skipped',locked_at=null,last_error='El usuario todavía no tiene un dispositivo suscrito.' where id=${row.id}`;
     skipped++;continue;
    }
    let delivered=0;
    for(const sub of subscriptions){
     try{
      await webpush.sendNotification({endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}},JSON.stringify({...row.payload,tag:'r360-'+row.rental_order_id}),{TTL:300});
      delivered++;
     }catch(error){
      if(error.statusCode===404||error.statusCode===410)await sql`delete from rental_push_subscriptions where id=${sub.id}`;
      else throw error;
     }
    }
    if(!delivered)throw Object.assign(new Error('Todas las suscripciones push estaban vencidas o fueron rechazadas.'),{permanent:true});
   }else{
    const token=process.env.WHATSAPP_ACCESS_TOKEN,version=process.env.WHATSAPP_API_VERSION;
    if(!token||!version)throw Object.assign(new Error('WhatsApp Cloud API no está configurada.'),{permanent:true});
    const [account]=await sql`select phone_number_id from whatsapp_business_accounts where organization_id=${row.organization_id} and active=true and phone_number_id is not null order by created_at desc limit 1`;
    if(!account)throw Object.assign(new Error('No hay un número de WhatsApp Business activo.'),{permanent:true});
    const [conversation]=await sql`select last_inbound_at from whatsapp_conversations where organization_id=${row.organization_id} and phone_e164=${row.recipient_phone} order by last_message_at desc limit 1`;
    const withinWindow=conversation?.last_inbound_at&&new Date(conversation.last_inbound_at).getTime()>Date.now()-86400000;
    let payload;
    if(withinWindow){
     payload={messaging_product:'whatsapp',to:String(row.recipient_phone).replace(/[^0-9]/g,''),type:'text',text:{body:toText(row)}};
    }else{
     const template=process.env.WHATSAPP_TEMPLATE_RENTAL_UPDATE||process.env.WHATSAPP_TEMPLATE_ORDER_UPDATE;
     if(!template)throw Object.assign(new Error('Fuera de la ventana de 24 horas: falta una plantilla de actualización de alquiler aprobada en Meta.'),{permanent:true});
     const p=row.payload||{};
     payload={messaging_product:'whatsapp',to:String(row.recipient_phone).replace(/[^0-9]/g,''),type:'template',template:{name:template,language:{code:process.env.WHATSAPP_TEMPLATE_LANGUAGE||'es_CO'},components:[{type:'body',parameters:[{type:'text',text:String(p.customer_name||'cliente')},{type:'text',text:String(p.status||p.event_key||'actualización')},{type:'text',text:String(p.body||'Consulta el seguimiento en la aplicación')}]}]}};
    }
    const result=await sendMetaMessage({version,phoneNumberId:account.phone_number_id,token,payload});
    await sql`update rental_notification_outbox set provider_message_id=${result.messages?.[0]?.id||null} where id=${row.id}`;
   }
   await sql`update rental_notification_outbox set status='sent',sent_at=now(),locked_at=null,last_error=null where id=${row.id}`;
   sent++;
  }catch(error){
   const permanent=Boolean(error.permanent);
   await sql`update rental_notification_outbox set status=${permanent?'skipped':'failed'},locked_at=null,last_error=${String(error.message||'Fallo de entrega').slice(0,500)},available_at=now()+make_interval(mins=>least(60,5*attempts)) where id=${row.id}`;
   if(permanent)skipped++;else failed++;
  }
 }
 return {sent,skipped,failed};
}
