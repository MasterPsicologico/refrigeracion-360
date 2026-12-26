import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { ensureRentalSchema } from '../_lib/rental-schema.js';
import { handler, requireUser, admin, only } from '../_lib/auth.js';

const TZ = 'America/Bogota';
const dayKey = d => d.toISOString().slice(0,10);
const parseDay = s => new Date(s+'T12:00:00Z');
const shiftDay = (s,n) => { const d=parseDay(s); d.setUTCDate(d.getUTCDate()+n); return dayKey(d); };
const round = n => Math.round((Number(n)||0)*10)/10;
const clamp = n => Math.max(0,n);

export default handler(async(req,res)=>{
 if(!only(req,res,'GET'))return;
 await ensureSchema();
 await ensureRentalSchema();
 const me=await requireUser(req); await admin(me);
 const sql=db();

 // Defensive, idempotent migration for the forecasting table. The dashboard
 // must be able to recover even when an older deployment/database missed the
 // central schema initialization. Run this on the same connection used below.
 await sql`
  create table if not exists demand_forecast_buckets (
   id bigserial primary key,
   organization_id uuid not null references organizations(id) on delete cascade,
   forecast_date date not null,
   hour smallint not null check(hour between 0 and 23),
   predicted_count numeric(10,2) not null check(predicted_count>=0),
   actual_count integer check(actual_count>=0),
   model_version text not null default 'seasonal-adaptive-v1',
   created_at timestamptz not null default now(),
   evaluated_at timestamptz,
   unique(organization_id,forecast_date,hour)
  )
 `;
 await sql`create index if not exists demand_forecast_org_date on demand_forecast_buckets(organization_id,forecast_date desc)`;
 const [clock]=await sql`select (now() at time zone 'America/Bogota')::date::text as today,
  extract(hour from now() at time zone 'America/Bogota')::int as hour,
  extract(dow from now() at time zone 'America/Bogota')::int as weekday`;
 const today=clock.today, currentHour=Number(clock.hour), weekday=Number(clock.weekday);
 const buckets=await sql`select (activity.created_at at time zone 'America/Bogota')::date::text as day,
  extract(hour from activity.created_at at time zone 'America/Bogota')::int as hour,
  count(*)::int as total
  from (
   select created_at from service_orders where organization_id=${me.organization_id} and created_at>=now()-interval '400 days'
   union all
   select created_at from rental_orders where organization_id=${me.organization_id} and status<>'cancelled' and created_at>=now()-interval '400 days'
  ) activity
  group by 1,2 order by 1,2`;
 const countMap=new Map(buckets.map(x=>[x.day+'|'+Number(x.hour),Number(x.total)]));
 const recentObserved=buckets.filter(x=>x.day>=shiftDay(today,-56)).reduce((a,b)=>a+Number(b.total),0);
 const dailyMap=new Map();
 for(const x of buckets)dailyMap.set(x.day,(dailyMap.get(x.day)||0)+Number(x.total));
 const todayHours=Array.from({length:24},(_,hour)=>({label:String(hour).padStart(2,'0')+':00',actual:hour<=currentHour?(countMap.get(today+'|'+hour)||0):null,predicted:null}));
 const mondayOffset=(weekday+6)%7, weekStart=shiftDay(today,-mondayOffset);
 const week=Array.from({length:7},(_,i)=>{const d=shiftDay(weekStart,i);return {label:['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'][i],date:d,actual:dailyMap.get(d)||0}});
 const monthStart=today.slice(0,8)+'01';
 const monthEnd=shiftDay(shiftDay(monthStart,32).slice(0,8)+'01',-1);
 const month=[];
 for(let d=monthStart;d<=monthEnd;d=shiftDay(d,1))month.push({label:d.slice(8,10),date:d,actual:dailyMap.get(d)||0});
 const monthNames=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
 const currentMonth=parseDay(today.slice(0,7)+'-01');
 const year=Array.from({length:12},(_,i)=>{const d=new Date(currentMonth);d.setUTCMonth(d.getUTCMonth()-(11-i));const start=dayKey(d),end=shiftDay(shiftDay(start,32).slice(0,8)+'01',-1);let total=0;for(let day=start;day<=end;day=shiftDay(day,1))total+=dailyMap.get(day)||0;return {label:monthNames[d.getUTCMonth()],month:start.slice(0,7),actual:total};});
 const [calibration]=await sql`select count(*)::int as samples,
  coalesce(avg(actual_count-predicted_count),0)::float as bias,
  coalesce(avg(abs(actual_count-predicted_count)),0)::float as mae
  from demand_forecast_buckets
  where organization_id=${me.organization_id} and evaluated_at is not null
   and forecast_date>=((now() at time zone 'America/Bogota')::date-interval '90 days')::date`;
 const pending=await sql`select id,forecast_date::text as day,hour,predicted_count
  from demand_forecast_buckets where organization_id=${me.organization_id}
   and evaluated_at is null and (forecast_date<${today}::date or (forecast_date=${today}::date and hour<${currentHour}))`;
 for(const p of pending){
  const actual=countMap.get(p.day+'|'+Number(p.hour))||0;
  await sql`update demand_forecast_buckets set actual_count=${actual},evaluated_at=now()
   where id=${p.id} and evaluated_at is null`;
 }
 const bias=Number(calibration.bias)||0;
 const modelVersion='seasonal-adaptive-v1';
 for(let hour=currentHour;hour<24;hour++){
  const samples=[];
  for(let w=1;w<=8;w++)samples.push(countMap.get(shiftDay(today,-7*w)+'|'+hour)||0);
  const seasonal=samples.reduce((a,b)=>a+b,0)/samples.length;
  const recentDays=[];
  for(let back=1;back<=28;back++)recentDays.push(countMap.get(shiftDay(today,-back)+'|'+hour)||0);
  const recent=recentDays.reduce((a,b)=>a+b,0)/recentDays.length;
  const predicted=recentObserved<4?null:round(clamp((seasonal*.65+recent*.35)+bias*.2));
  if(predicted!==null){
   await sql`insert into demand_forecast_buckets(organization_id,forecast_date,hour,predicted_count,model_version)
    values(${me.organization_id},${today}::date,${hour},${predicted},${modelVersion})
    on conflict(organization_id,forecast_date,hour) do nothing`;
  }
 }
 const forecastRows=await sql`select hour,predicted_count,actual_count,evaluated_at
  from demand_forecast_buckets where organization_id=${me.organization_id} and forecast_date=${today}::date order by hour`;
 const forecastMap=new Map(forecastRows.map(x=>[Number(x.hour),x]));
 for(const point of todayHours){const f=forecastMap.get(Number(point.label.slice(0,2)));if(f){point.predicted=Number(f.predicted_count);if(f.actual_count!==null)point.actual=Number(f.actual_count)}}
 const future=todayHours.filter(x=>x.predicted!==null&&Number(x.label.slice(0,2))>=currentHour);
 const peak=future.reduce((best,p)=>!best||p.predicted>best.predicted?p:best,null);
 const meaningfulPeak=peak&&peak.predicted>0?peak:null;
 const [modelStats]=await sql`select count(*)::int as evaluated,
  coalesce(round(avg(abs(actual_count-predicted_count))::numeric,2),0)::float as mae,
  coalesce(round((100*(1-sum(abs(actual_count-predicted_count))/nullif(sum(greatest(actual_count,predicted_count,1)),0)))::numeric,1),0)::float as accuracy
  from demand_forecast_buckets where organization_id=${me.organization_id}
  and evaluated_at is not null and forecast_date>=((now() at time zone 'America/Bogota')::date-interval '90 days')::date`;
 return res.json({
  timezone:TZ,today,currentHour,
  periods:{today:todayHours,week,month,year},
  prediction:{available:future.length>0,peakHour:meaningfulPeak?.label||null,peakDemand:meaningfulPeak?.predicted??null,
   modelVersion,calibrationSamples:Number(calibration.samples)||0,mae:Number(modelStats.mae)||0,
   accuracy:Number(modelStats.accuracy)||0,evaluatedForecasts:Number(modelStats.evaluated)||0,
   historySamples:recentObserved,
   confidence: recentObserved>=30&&Number(calibration.samples)>=30?'media':recentObserved>=8?'inicial':'baja'},
  data:{ordersIn400Days:buckets.reduce((a,b)=>a+Number(b.total),0),hasYearHistory:year.some(x=>x.actual>0)}
 });
});
