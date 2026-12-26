import webpush from 'web-push';
import {db} from './_lib/db.js';
import {ensureSchema} from './_lib/schema.js';
import {ensureRentalSchema} from './_lib/rental-schema.js';
import {handler,requireUser} from './_lib/auth.js';
import {rentalBusinessAccess} from './_lib/rental-access.js';
import {sendMetaMessage} from './_lib/appointment-service.js';

const eventKeys=['order_created','worker_accepted','worker_assigned','worker_assignment_pending','pickup_worker_assigned','pickup_scheduled','pickup_rescheduled','worker_en_route','worker_arrived','delivered','pickup_reminder_15m','pickup_due','pickup_overdue_15m','pickup_en_route','pickup_arrived','collected','payment_received'];
const normalizePhone=value=>{
 const raw=String(value||'').trim();
 if(!raw.startsWith('+'))return null;
 const digits=raw.replace(/[^0-9]/g,'');
 if(digits.length<10||digits.length>15)return null;
 return '+'+digits;
};
const vapidReady=()=>Boolean(process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY&&process.env.VAPID_SUBJECT);
const configurePush=()=>{
 if(!vapidReady())throw Object.assign(new Error('Faltan VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY en las variables de Vercel.'),{status:503});
 webpush.setVapidDetails(process.env.VAPID_SUBJECT,process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);
};

export default handler(async(req,res)=>{
 await ensureSchema();await ensureRentalSchema();
 const user=await requireUser(req),sql=db();
 const businessId=String(req.query?.business_id||req.body?.business_id||'');
 const access=await rentalBusinessAccess(user,businessId);
 if(req.method==='GET'){
  const [contact]=await sql`select whatsapp_phone_e164,whatsapp_notifications_enabled,whatsapp_consent_at from users where id=${user.id} and organization_id=${user.organization_id}`;
  const [saved]=await sql`select preferences from rental_notification_preferences where user_id=${user.id} and rental_business_id=${access.business.id}`;
  const subscriptions=await sql`select id,active,created_at,updated_at from rental_push_subscriptions where user_id=${user.id} and rental_business_id=${access.business.id} order by created_at desc`;
  return res.json({contact,preferences:saved?.preferences||null,subscriptions,push:{available:vapidReady(),publicKey:process.env.VAPID_PUBLIC_KEY||null},whatsapp:{configured:Boolean(process.env.WHATSAPP_ACCESS_TOKEN&&process.env.WHATSAPP_API_VERSION)},reminders:{configured:Boolean(process.env.QSTASH_TOKEN&&process.env.RENTAL_JOBS_SECRET&&(process.env.APP_BASE_URL||process.env.VERCEL_URL||process.env.VERCEL_PROJECT_PRODUCTION_URL))}});
 }
 if(req.method==='DELETE'){
  const id=String(req.body?.subscription_id||'');
  await sql`delete from rental_push_subscriptions where id=${id} and user_id=${user.id} and rental_business_id=${access.business.id}`;
  return res.json({ok:true});
 }
 if(req.method!=='POST')return res.status(405).json({error:'Método no permitido.'});
 const body=req.body||{};
 if(body.action==='save_contact'){
  const phone=body.whatsapp_enabled?normalizePhone(body.whatsapp_phone_e164):normalizePhone(body.whatsapp_phone_e164);
  if(body.whatsapp_enabled&&!phone)return res.status(400).json({error:'Registra un WhatsApp válido con código de país, por ejemplo +573001234567.'});
  await sql`update users set whatsapp_phone_e164=${phone},whatsapp_notifications_enabled=${Boolean(body.whatsapp_enabled)},whatsapp_consent_at=case when ${Boolean(body.whatsapp_enabled)} then coalesce(whatsapp_consent_at,now()) else null end where id=${user.id} and organization_id=${user.organization_id}`;
  return res.json({ok:true});
 }
 if(body.action==='save_preferences'){
  const source=body.preferences||{},events={};
  for(const key of eventKeys)events[key]=source.events?.[key]!==false;
  const preferences={in_app:source.in_app!==false,push:source.push!==false,whatsapp:source.whatsapp===true,events};
  await sql`insert into rental_notification_preferences(user_id,rental_business_id,preferences,updated_at)
   values(${user.id},${access.business.id},${sql.json(preferences)},now())
   on conflict(user_id,rental_business_id) do update set preferences=excluded.preferences,updated_at=now()`;
  return res.json({ok:true,preferences});
 }
 if(body.action==='subscribe'){
  const sub=body.subscription||{},endpoint=String(sub.endpoint||''),keys=sub.keys||{};
  if(!endpoint.startsWith('https://')||!keys.p256dh||!keys.auth)return res.status(400).json({error:'La suscripción push del navegador está incompleta.'});
  await sql`insert into rental_push_subscriptions(organization_id,rental_business_id,user_id,endpoint,p256dh,auth,user_agent,expiration_time,active,updated_at)
   values(${user.organization_id},${access.business.id},${user.id},${endpoint},${String(keys.p256dh)},${String(keys.auth)},${String(req.headers['user-agent']||'').slice(0,500)},${sub.expirationTime||null},true,now())
   on conflict(endpoint) do update set organization_id=excluded.organization_id,rental_business_id=excluded.rental_business_id,user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,user_agent=excluded.user_agent,expiration_time=excluded.expiration_time,active=true,updated_at=now()`;
  return res.status(201).json({ok:true});
 }
 if(body.action==='test_push'){
  configurePush();
  const [subscription]=await sql`select * from rental_push_subscriptions where id=${String(body.subscription_id||'')} and user_id=${user.id} and rental_business_id=${access.business.id} and active=true`;
  if(!subscription)return res.status(404).json({error:'No se encontró una suscripción activa para este dispositivo.'});
  try{
   await webpush.sendNotification({endpoint:subscription.endpoint,keys:{p256dh:subscription.p256dh,auth:subscription.auth}},JSON.stringify({title:'Refrigeración 360',body:'Notificaciones push activas en este dispositivo.',url:'/'}),{TTL:60});
   return res.json({ok:true,message:'Push enviado al proveedor del navegador.'});
  }catch(error){
   if(error.statusCode===404||error.statusCode===410)await sql`delete from rental_push_subscriptions where id=${subscription.id}`;
   throw Object.assign(new Error('El proveedor push rechazó el envío: '+String(error.message||'error').slice(0,220)),{status:502});
  }
 }
 if(body.action==='test_whatsapp'){
  const [contact]=await sql`select whatsapp_phone_e164,whatsapp_notifications_enabled from users where id=${user.id} and organization_id=${user.organization_id}`;
  if(!contact?.whatsapp_notifications_enabled||!contact.whatsapp_phone_e164)return res.status(409).json({error:'Primero registra tu número y activa expresamente el consentimiento de WhatsApp.'});
  const token=process.env.WHATSAPP_ACCESS_TOKEN,version=process.env.WHATSAPP_API_VERSION;
  if(!token||!version)return res.status(503).json({error:'Faltan WHATSAPP_ACCESS_TOKEN y WHATSAPP_API_VERSION en Vercel.'});
  const [account]=await sql`select phone_number_id from whatsapp_business_accounts where organization_id=${user.organization_id} and active=true and phone_number_id is not null order by created_at desc limit 1`;
  if(!account)return res.status(409).json({error:'No hay un número de WhatsApp Business activo conectado a esta organización.'});
  const [conversation]=await sql`select last_inbound_at from whatsapp_conversations where organization_id=${user.organization_id} and phone_e164=${contact.whatsapp_phone_e164} order by last_message_at desc limit 1`;
  if(!conversation?.last_inbound_at||new Date(conversation.last_inbound_at).getTime()<Date.now()-24*60*60*1000)return res.status(409).json({error:'Para esta prueba Meta exige una conversación iniciada por el destinatario durante las últimas 24 horas. Abre WhatsApp y envía un mensaje al número de la empresa; después repite la prueba.'});
  const result=await sendMetaMessage({version,phoneNumberId:account.phone_number_id,token,payload:{messaging_product:'whatsapp',to:contact.whatsapp_phone_e164.replace(/[^0-9]/g,''),type:'text',text:{body:'Refrigeración 360: prueba de notificaciones correcta. Este número recibirá avisos según tus preferencias.'}}});
  return res.json({ok:true,message_id:result.messages?.[0]?.id||null});
 }
 return res.status(400).json({error:'Acción de notificaciones desconocida.'});
});
