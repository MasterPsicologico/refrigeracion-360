import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { ensureRentalSchema } from '../_lib/rental-schema.js';
import { dispatchPendingNotifications } from '../_lib/appointment-service.js';

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET'&&req.method!=='POST')return res.status(405).json({error:'Método no permitido.'});
  const secret=process.env.CRON_SECRET;
  const supplied=String(req.headers.authorization||'').replace(/^Bearer\\s+/i,'')||String(req.query?.secret||'');
  if(!secret||supplied.length!==secret.length||!Buffer.from(supplied).equals(Buffer.from(secret)))return res.status(401).json({error:'Credencial de automatización inválida.'});
  try{
    await ensureSchema();await ensureRentalSchema();
    const sql=db();
    const due=await sql`select r.id,r.organization_id,r.rental_business_id,r.customer_name,r.phone,r.address,r.pickup_at,
      case when r.pickup_at<=now() then 'due' else '10m' end as reminder_kind
      from rental_orders r
      where r.status='delivered' and r.pickup_at is not null
       and ((r.pickup_at<=now() and r.pickup_reminder_due_sent_at is null) or (r.pickup_at>now() and r.pickup_at<=now()+interval '10 minutes' and r.pickup_reminder_10m_sent_at is null))
      order by r.pickup_at asc limit 100 for update skip locked`;
    let queued=0;
    for(const order of due){
      const kind=order.reminder_kind;
      const stamp=kind==='due'?'pickup_reminder_due_sent_at':'pickup_reminder_10m_sent_at';
      const eventKey='rental-pickup-'+kind+':'+order.id;
      const [claimed]=await sql`update rental_orders set ${sql(stamp)}=now(),updated_at=now()
        where id=${order.id} and status='delivered' and ${sql(stamp)} is null returning id`;
      if(!claimed)continue;
      const phone=String(order.phone||'').replace(/[^0-9+]/g,'');
      if(phone){
        await sql`insert into notification_outbox(organization_id,event_key,recipient_phone,payload)
          values(${order.organization_id},${eventKey},${phone},${sql.json({kind:'rental_pickup_reminder',reminder_kind:kind,customer_name:order.customer_name,address:order.address,pickup_at:order.pickup_at})})
          on conflict(organization_id,event_key,recipient_phone) do nothing`;
        queued++;
      }
    }
    const dispatch=await dispatchPendingNotifications(sql,{limit:100});
    return res.json({ok:true,checked:due.length,queued,dispatch,ranAt:new Date().toISOString()});
  }catch(error){console.error('rental reminder cron:',error);return res.status(500).json({ok:false,error:error.message||'Fallo del programador de recogidas.'})}
}
