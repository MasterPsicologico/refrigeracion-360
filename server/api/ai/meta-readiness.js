import { handler, requireUser, admin, only } from '../_lib/auth.js';
import {requirePlatformSuperAdmin} from '../_lib/platform-access.js';
import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
export default handler(async(req,res)=>{
 if(!only(req,res,'GET'))return;
 await ensureSchema();
 const me=await requireUser(req);await requirePlatformSuperAdmin(me);
 if(req.query?.mode==='verify-inbound'){
  const recipient=String(req.query.recipient||'').replace(/\D/g,'');
  const allowed=String(process.env.META_TEST_RECIPIENT||'').replace(/\D/g,'');
  if(!recipient||!allowed||recipient!==allowed)return res.status(403).json({ok:false,error:'Solo se permite consultar el número QA configurado en META_TEST_RECIPIENT.'});
  const sql=db();
  const [row]=await sql`select c.id,c.last_inbound_at,
   (select m.external_message_id from whatsapp_messages m where m.conversation_id=c.id and m.direction='inbound' and m.created_at>now()-interval '15 minutes' order by m.created_at desc limit 1) as inbound_id,
   (select m.body from whatsapp_messages m where m.conversation_id=c.id and m.direction='inbound' order by m.created_at desc limit 1) as inbound_body,
   (select m.body from whatsapp_messages m where m.conversation_id=c.id and m.direction='outbound' and m.created_at>(select max(i.created_at) from whatsapp_messages i where i.conversation_id=c.id and i.direction='inbound') order by m.created_at desc limit 1) as assistant_reply
   from whatsapp_conversations c where c.organization_id=${me.organization_id} and c.wa_id=${recipient} and c.last_inbound_at>now()-interval '15 minutes' limit 1`;
  return res.json({ok:Boolean(row?.inbound_id&&row?.assistant_reply),conversation_found:Boolean(row),inbound_received:Boolean(row?.inbound_id),assistant_replied:Boolean(row?.assistant_reply),inbound_id:row?.inbound_id||null,inbound_at:row?.last_inbound_at||null,assistant_reply:row?.assistant_reply||null});
 }
 const checks=[
  ['WHATSAPP_ACCESS_TOKEN','Token de acceso de WhatsApp Cloud API'],
  ['WHATSAPP_PHONE_NUMBER_ID','Identificador del número emisor'],
  ['WHATSAPP_VERIFY_TOKEN','Token de verificación del webhook'],
  ['META_APP_SECRET','Secreto de la aplicación para validar firma'],
  ['WHATSAPP_API_VERSION','Versión de Graph API']
 ];
 const configured=checks.map(([key,label])=>({key,label,configured:Boolean(process.env[key])}));
 const optional=[{key:'WHATSAPP_WABA_ID',label:'WABA ID para prueba Graph API'},{key:'META_TEST_RECIPIENT',label:'Destinatario QA autorizado'},{key:'META_TEST_TEMPLATE',label:'Plantilla de prueba aprobada'}].map(x=>({...x,configured:Boolean(process.env[x.key]),optional:true}));
 return res.json({ready:configured.every(x=>x.configured),configured,optional,missing:configured.filter(x=>!x.configured).map(x=>x.key),note:'La presencia de variables no demuestra que los permisos, el número, las plantillas o el webhook estén validados. Ejecuta la prueba real de Meta con un destinatario de prueba autorizado.'});
});
