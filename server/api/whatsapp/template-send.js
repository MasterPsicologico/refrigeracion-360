import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, admin, only, requirePermission } from '../_lib/auth.js';
import {requirePlatformSuperAdmin} from '../_lib/platform-access.js';

export default handler(async(req,res)=>{
 if(!only(req,res,'POST'))return;
 await ensureSchema(); const user=await requireUser(req); await requirePlatformSuperAdmin(user); await requirePermission(user,'whatsapp.reply');
 const token=process.env.WHATSAPP_ACCESS_TOKEN, phoneId=process.env.WHATSAPP_PHONE_NUMBER_ID, version=process.env.WHATSAPP_API_VERSION;
 if(!token||!phoneId||!version||!/^v\d+\.\d+$/.test(version))return res.status(503).json({error:'Falta configurar correctamente WhatsApp Cloud API en Vercel.'});
 const {conversation_id,name,language='es',components=[]}=req.body||{};
 if(typeof conversation_id!=='string'||typeof name!=='string'||!/^[a-z0-9_]{2,512}$/.test(name)||typeof language!=='string'||!Array.isArray(components))return res.status(400).json({error:'Conversación, nombre de plantilla e idioma son obligatorios.'});
 if(components.length>10 || components.some(x=>!x || typeof x!=='object' || Array.isArray(x) || !['header','body','button'].includes(String(x.type||'').toLowerCase()) || (x.parameters && (!Array.isArray(x.parameters) || x.parameters.length>20))))return res.status(400).json({error:'Los componentes de plantilla no tienen un formato válido.'});
 if(!/^[a-z]{2}(?:_[A-Z]{2})?$/.test(language))return res.status(400).json({error:'El código de idioma debe tener formato como es o es_CO.'});
 const sql=db();
 const [mappedAccount]=await sql`select id from whatsapp_business_accounts where organization_id=${user.organization_id} and phone_number_id=${phoneId} and active=true`;
 if(!mappedAccount)return res.status(403).json({error:'El número de WhatsApp configurado no está asociado a esta empresa. Se bloqueó el envío para evitar mezclar conversaciones entre organizaciones.'}); const [c]=await sql`select id,wa_id from whatsapp_conversations where id=${conversation_id} and organization_id=${user.organization_id}`;
 if(!c)return res.status(404).json({error:'Conversación no encontrada.'});
 const [saved]=await sql`insert into whatsapp_messages(conversation_id,direction,message_type,body,delivery_status,payload) values(${c.id},'outbound','template',${name},'sending',${sql.json({source:'admin_template',user_id:user.id,language})}) returning id`;
 try{
  const response=await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:c.wa_id,type:'template',template:{name,language:{code:language},...(components.length?{components}:{})}})});
  const result=await response.json().catch(()=>({}));
  if(!response.ok){const reason=result.error?.message||'Meta rechazó la plantilla.';await sql`update whatsapp_messages set delivery_status='failed',payload=${sql.json({source:'admin_template',error:reason})} where id=${saved.id}`;return res.status(502).json({error:reason});}
  const messageId=result.messages?.[0]?.id||null;
  await sql`update whatsapp_messages set external_message_id=${messageId},delivery_status='sent',sent_at=now(),payload=${sql.json({source:'admin_template',meta_message_id:messageId,template:name,language})} where id=${saved.id}`;
  await sql`update whatsapp_conversations set last_message_at=now(),updated_at=now() where id=${c.id}`;
  return res.status(200).json({sent:true,message_id:messageId});
 }catch(e){await sql`update whatsapp_messages set delivery_status='failed' where id=${saved.id}`;throw e;}
});
