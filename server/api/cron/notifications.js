import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { dispatchPendingNotifications } from '../_lib/appointment-service.js';

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET'&&req.method!=='POST')return res.status(405).json({error:'Método no permitido.'});
  const secret=process.env.CRON_SECRET;
  const supplied=String(req.headers.authorization||'').replace(/^Bearer\s+/i,'')||String(req.query?.secret||'');
  if(!secret||supplied.length!==secret.length||!Buffer.from(supplied).equals(Buffer.from(secret)))return res.status(401).json({error:'Credencial de automatización inválida.'});
  try{
    await ensureSchema();
    const sql=db();
    const recovered=await sql`update notification_outbox set status='pending',locked_at=null,available_at=now(),last_error=coalesce(last_error,'Proceso interrumpido; reencolado automáticamente.')
      where status='sending' and locked_at<now()-interval '10 minutes' returning id`;
    const result=await dispatchPendingNotifications(sql,{limit:30});
    const exhausted=await sql`select count(*)::int as total from notification_outbox where status='failed' and attempts>=5`;
    return res.json({ok:true,recovered:recovered.length,...result,deadLetterCount:exhausted.total,ranAt:new Date().toISOString()});
  }catch(error){console.error('notification cron:',error);return res.status(500).json({ok:false,error:error.message||'Fallo del despachador.'})}
}
