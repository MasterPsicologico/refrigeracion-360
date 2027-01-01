import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, admin, only } from '../_lib/auth.js';
import {requirePlatformSuperAdmin} from '../_lib/platform-access.js';

export default handler(async(req,res)=>{
  const me=await requireUser(req);await requirePlatformSuperAdmin(me);
  const sql=db();
  if(req.method==='GET'){
    const [counts]=await sql`select
      count(*) filter(where status='pending')::int as pending,
      count(*) filter(where status='sending')::int as sending,
      count(*) filter(where status='sent')::int as sent,
      count(*) filter(where status='skipped')::int as skipped,
      count(*) filter(where status='failed' and attempts<5)::int as retrying,
      count(*) filter(where status='failed' and attempts>=5)::int as exhausted
      from notification_outbox where organization_id=${me.organization_id}`;
    const incidents=await sql`select id,outbox_id,event_key,severity,error_code,message,details,created_at
      from notification_incidents where organization_id=${me.organization_id} and resolved_at is null
      order by created_at desc limit 30`;
    const recent=await sql`select id,event_key,status,attempts,last_error,created_at,sent_at,delivered_at,read_at
      from notification_outbox where organization_id=${me.organization_id}
      order by created_at desc limit 30`;
    return res.json({counts,incidents,recent,whatsappConfigured:Boolean(process.env.WHATSAPP_ACCESS_TOKEN&&process.env.WHATSAPP_API_VERSION)});
  }
  if(!only(req,res,'POST'))return;
  await ensureSchema();
  if(req.body?.action==='retry'){
    const id=String(req.body.id||'');
    const [row]=await sql`update notification_outbox set status='pending',attempts=0,available_at=now(),locked_at=null,last_error=null
      where id=${id} and organization_id=${me.organization_id} and status in ('failed','skipped') returning id`;
    if(!row)return res.status(404).json({error:'No se encontró una notificación reintentable de esta empresa.'});
    return res.json({ok:true,id:row.id});
  }
  return res.status(400).json({error:'Acción no válida.'});
});
