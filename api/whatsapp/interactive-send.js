import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, admin, only } from '../_lib/auth.js';

export default handler(async(req,res)=>{
 if(!only(req,res,'POST'))return;
 await ensureSchema(); const user=await requireUser(req); await admin(user);
 const token=process.env.WHATSAPP_ACCESS_TOKEN, phoneId=process.env.WHATSAPP_PHONE_NUMBER_ID, version=process.env.WHATSAPP_API_VERSION;
 if(!token||!phoneId||!version||!/^v\\d+\\.\\d+$/.test(version))return res.status(503).json({error:'Falta configurar correctamente WhatsApp Cloud API en Vercel.'});
 const {conversation_id,interactive}=req.body||{};
 if(typeof conversation_id!=='string'||!interactive||!['button','list'].includes(interactive.type))return res.status(400).json({error:'Indica una conversación y un mensaje interactivo button o list.'});
 const sql=db();
 const [mappedAccount]=await sql`select id from whatsapp_business_accounts where organization_id=${user.organization_id} and phone_number_id=${phoneId} and active=true`;
 if(!mappedAccount)return res.status(403).json({error:'El número de WhatsApp configurado no está asociado a esta empresa. Se bloqueó el envío para evitar mezclar conversaciones entre organizaciones.'});const [c]=await sql`select id,wa_id,last_inbound_at from whatsapp_conversations where id=${conversation_id} and organization_id=${user.organization_id}`;
 if(!c)return res.status(404).json({error:'Conversación no encontrada.'});
 if(!c.last_inbound_at||Date.now()-new Date(c.last_inbound_at).getTime()>86400000)return res.status(409).json({error:'Los mensajes interactivos de sesión requieren una ventana de atención abierta. Fuera de ella utiliza una plantilla aprobada.'});
 const type=interactive.type;const payload={messaging_product:'whatsapp',to:c.wa_id,type:'interactive',interactive};
 const [saved]=await sql`insert into whatsapp_messages(conversation_id,direction,message_type,body,delivery_status,payload) values(${c.id},'outbound','interactive',${interactive.body?.text||'Mensaje interactivo'},'sending',${sql.json({source:'admin_interactive',user_id:user.id,interactive})}) returning id`;
 const response=await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(payload)});
 const result=await response.json().catch(()=>({}));
 if(!response.ok){const reason=result.error?.message||'Meta rechazó el mensaje interactivo.';await sql`update whatsapp_messages set delivery_status='failed',payload=${sql.json({source:'admin_interactive',error:reason})} where id=${saved.id}`;return res.status(502).json({error:reason});}
 const messageId=result.messages?.[0]?.id||null;
 await sql`update whatsapp_messages set external_message_id=${messageId},delivery_status='sent',sent_at=now(),payload=${sql.json({source:'admin_interactive',meta_message_id:messageId,interactive})} where id=${saved.id}`;
 await sql`update whatsapp_conversations set last_message_at=now(),updated_at=now() where id=${c.id}`;
 return res.status(200).json({sent:true,message_id:messageId});
});
