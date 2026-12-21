import {db} from './db.js';

const baseUrl=()=>String(process.env.APP_BASE_URL||(process.env.VERCEL_URL&&'https://'+process.env.VERCEL_URL)||(process.env.VERCEL_PROJECT_PRODUCTION_URL&&'https://'+process.env.VERCEL_PROJECT_PRODUCTION_URL)||'').replace(/\/$/,'');
async function cancelRemote(id){
 if(!id||!process.env.QSTASH_TOKEN)return;
 try{await fetch('https://qstash.upstash.io/v2/messages?messageIds='+encodeURIComponent(id),{method:'DELETE',headers:{Authorization:'Bearer '+process.env.QSTASH_TOKEN}})}catch{}
}
async function publishJob(job){
 const token=process.env.QSTASH_TOKEN,secret=process.env.RENTAL_JOBS_SECRET,url=baseUrl();
 if(!token||!secret||!url)throw new Error('Faltan QSTASH_TOKEN, RENTAL_JOBS_SECRET o APP_BASE_URL para programar recordatorios individuales.');
 const response=await fetch('https://qstash.upstash.io/v2/publish/'+encodeURIComponent(url+'/api/rental-notifications/jobs'),{
  method:'POST',
  headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Upstash-Not-Before':String(Math.floor(new Date(job.run_at).getTime()/1000)),'Upstash-Forward-Authorization':'Bearer '+secret},
  body:JSON.stringify({job_id:job.id})
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||'QStash no pudo programar el recordatorio.');
 return data.messageId||data.message_id||null;
}
export async function syncRentalPickupReminders(orderId){
 const sql=db();
 const [order]=await sql`select id,organization_id,rental_business_id,status,pickup_at from rental_orders where id=${orderId}`;
 if(!order)return {scheduled:0,cancelled:0};
 const old=await sql`update rental_notification_jobs set status='cancelled',updated_at=now() where rental_order_id=${orderId} and status='scheduled' returning id,provider_schedule_id`;
 for(const job of old)await cancelRemote(job.provider_schedule_id);
 const active=['delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived'];
 if(!active.includes(order.status)||!order.pickup_at)return {scheduled:0,cancelled:old.length};
 const pickupAt=new Date(order.pickup_at),now=Date.now();
 const reminders=pickupAt.getTime()<=now
  ?[{type:'pickup_overdue_15m',runAt:new Date(now+15*60000)}]
  :[{type:'pickup_reminder_15m',runAt:new Date(pickupAt.getTime()-15*60000)},{type:'pickup_due',runAt:pickupAt}].filter(x=>x.runAt.getTime()>now);
 let scheduled=0;
 for(const reminder of reminders){
  const runAt=reminder.runAt.toISOString(),dedupeKey=order.id+':'+reminder.type+':'+pickupAt.toISOString()+':'+runAt;
  const [job]=await sql`insert into rental_notification_jobs(organization_id,rental_business_id,rental_order_id,job_type,run_at,dedupe_key,payload)
   values(${order.organization_id},${order.rental_business_id},${order.id},${reminder.type},${runAt},${dedupeKey},${sql.json({pickup_at:pickupAt.toISOString()})})
   on conflict(dedupe_key) do update set status='scheduled',run_at=excluded.run_at,updated_at=now() returning *`;
  try{
   const messageId=await publishJob(job);
   await sql`update rental_notification_jobs set provider_schedule_id=${messageId},status='scheduled',updated_at=now() where id=${job.id}`;
   scheduled++;
  }catch(error){
   await sql`update rental_notification_jobs set status='failed',last_error=${String(error.message).slice(0,500)},updated_at=now() where id=${job.id}`;
  }
 }
 return {scheduled,cancelled:old.length};
}
export async function processRentalPickupReminder(jobId){
 const sql=db();
 const [job]=await sql`select * from rental_notification_jobs where id=${jobId} for update`;
 if(!job||job.status!=='scheduled')return {ok:true,ignored:true};
 const [order]=await sql`select * from rental_orders where id=${job.rental_order_id} and rental_business_id=${job.rental_business_id}`;
 if(!order||!['delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived'].includes(order.status)||!order.pickup_at){
  await sql`update rental_notification_jobs set status='cancelled',updated_at=now() where id=${job.id}`;
  return {ok:true,ignored:true};
 }
 const pickupAt=new Date(order.pickup_at),runAt=new Date(job.run_at),now=Date.now();
 if(job.job_type==='pickup_reminder_15m'&&Math.abs(pickupAt.getTime()-15*60000-runAt.getTime())>60000){
  await sql`update rental_notification_jobs set status='cancelled',updated_at=now() where id=${job.id}`;
  return {ok:true,ignored:true,reason:'pickup_time_changed'};
 }
 if(job.job_type==='pickup_due'&&Math.abs(pickupAt.getTime()-runAt.getTime())>60000){
  await sql`update rental_notification_jobs set status='cancelled',updated_at=now() where id=${job.id}`;
  return {ok:true,ignored:true,reason:'pickup_time_changed'};
 }
 if(job.job_type==='pickup_overdue_15m'&&(pickupAt.getTime()>now||runAt.getTime()>now+60000)){
  await sql`update rental_notification_jobs set status='cancelled',updated_at=now() where id=${job.id}`;
  return {ok:true,ignored:true,reason:'not_overdue'};
 }
 const eventType=job.job_type==='pickup_reminder_15m'?'pickup_reminder_15m':job.job_type==='pickup_due'?'pickup_reminder_due':'pickup_reminder_overdue_15m';
 await sql.begin(async tx=>{
  const [locked]=await tx`select id from rental_notification_jobs where id=${job.id} and status='scheduled' for update`;
  if(!locked)return;
  await tx`update rental_notification_jobs set status='sent',updated_at=now() where id=${job.id}`;
  if(job.job_type==='pickup_reminder_15m')await tx`update rental_orders set pickup_reminder_15m_sent_at=now(),updated_at=now() where id=${order.id}`;
  else {
   const [beforePickup]=await tx`select pickup_worker_id,delivery_worker_id,status from rental_orders where id=${order.id} for update`;
   const shouldActivate=['delivered','pickup_scheduled'].includes(beforePickup?.status);
   await tx`update rental_orders set pickup_reminder_due_sent_at=now(),pickup_worker_id=coalesce(pickup_worker_id,delivery_worker_id),status=case when ${shouldActivate} then 'pickup_worker_assigned' else status end,updated_at=now() where id=${order.id}`;
   if(shouldActivate&&!beforePickup?.pickup_worker_id&&beforePickup?.delivery_worker_id)await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,event_type,from_status,to_status,details) values(${order.organization_id},${order.rental_business_id},${order.id},'assign_pickup_worker',${beforePickup.status},'pickup_worker_assigned',${tx.json({worker_id:beforePickup.delivery_worker_id,source:'automatic_delivery_worker_pickup_assignment'})})`;
  }
  await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,event_type,from_status,to_status,details)
   values(${order.organization_id},${order.rental_business_id},${order.id},${eventType},${order.status},${order.status},${tx.json({pickup_at:order.pickup_at,scheduled_job_id:job.id})})`;
 });
 if(job.job_type==='pickup_due'||job.job_type==='pickup_overdue_15m'){
  const nextAt=new Date(Date.now()+15*60000),nextIso=nextAt.toISOString(),dedupeKey=order.id+':pickup_overdue_15m:'+pickupAt.toISOString()+':'+nextIso;
  const [next]=await sql`insert into rental_notification_jobs(organization_id,rental_business_id,rental_order_id,job_type,run_at,dedupe_key,payload)
   values(${order.organization_id},${order.rental_business_id},${order.id},'pickup_overdue_15m',${nextIso},${dedupeKey},${sql.json({pickup_at:pickupAt.toISOString()})})
   on conflict(dedupe_key) do nothing returning *`;
  if(next){
   try{const messageId=await publishJob(next);await sql`update rental_notification_jobs set provider_schedule_id=${messageId},status='scheduled',updated_at=now() where id=${next.id}`}
   catch(error){await sql`update rental_notification_jobs set status='failed',last_error=${String(error.message).slice(0,500)},updated_at=now() where id=${next.id}`}
  }
 }
 return {ok:true,event:eventType};
}
