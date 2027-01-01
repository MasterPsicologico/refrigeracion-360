import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, admin, only } from '../_lib/auth.js';
import {requirePlatformSuperAdmin} from '../_lib/platform-access.js';

export default handler(async(req,res)=>{
 if(!only(req,res,'GET'))return;
 await ensureSchema();
 const me=await requireUser(req);await requirePlatformSuperAdmin(me);
 const sql=db();
 const [summary]=await sql`select count(*)::int as total,
  count(*) filter(where success)::int as successful,
  count(*) filter(where not success)::int as failed,
  coalesce(round(avg(latency_ms) filter(where success))::int,0) as avg_latency_ms,
  count(*) filter(where created_at>=now()-interval '24 hours')::int as last_24h
  from ai_assistant_events where organization_id=${me.organization_id}`;
 const models=await sql`select model,count(*)::int as requests,
  count(*) filter(where success)::int as successful,
  coalesce(round(avg(latency_ms) filter(where success))::int,0) as avg_latency_ms
  from ai_assistant_events where organization_id=${me.organization_id}
  and created_at>=now()-interval '30 days' group by model order by requests desc`;
 const recent=await sql`select id,provider,model,event_type,latency_ms,success,error_code,metadata,created_at
  from ai_assistant_events where organization_id=${me.organization_id}
  order by created_at desc limit 30`;
 return res.json({summary,models,recent});
});
