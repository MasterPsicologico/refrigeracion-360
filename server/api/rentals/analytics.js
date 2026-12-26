import {db} from '../_lib/db.js';
import {handler,requireUser,only} from '../_lib/auth.js';
import {rentalBusinessAccess} from '../_lib/rental-access.js';

const TZ='America/Bogota';
const dayKey=d=>{if(!(d instanceof Date)||Number.isNaN(d.getTime()))throw new Error('No fue posible calcular una fecha válida para las gráficas.');return d.toISOString().slice(0,10)};
const parseDay=s=>{const d=new Date(String(s||'')+'T12:00:00Z');if(Number.isNaN(d.getTime()))throw new Error('La fecha de referencia de las gráficas no es válida.');return d};
const shiftDay=(s,n)=>{const d=parseDay(s);d.setUTCDate(d.getUTCDate()+n);return dayKey(d)};
const todayInBogota=()=>{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=t=>parts.find(p=>p.type===t)?.value;return get('year')+'-'+get('month')+'-'+get('day')};
const money=n=>Number(n)||0;

export default handler(async(req,res)=>{
 if(!only(req,res,'GET'))return;
 const user=await requireUser(req),businessId=String(req.query?.business_id||'').trim();
 if(!businessId)return res.status(400).json({error:'Selecciona una empresa de alquiler.'});
 const access=await rentalBusinessAccess(user,businessId);
 if(!access.canManage)return res.status(403).json({error:'No tienes permiso para consultar las estadísticas de esta empresa.'});
 const sql=db(),business=access.business;
 const orders=await sql`select r.id,r.rental_business_id,r.customer_name,r.phone,r.status,r.payment_status,r.amount,r.delivery_fee,r.hours,r.created_at,r.delivered_at,r.collected_at,r.machine_id,m.asset_code
  from rental_orders r left join rental_machines m on m.id=r.machine_id
  where r.organization_id=${business.organization_id} and r.rental_business_id=${businessId}
   and r.created_at>=now()-interval '400 days'
  order by r.created_at desc`;
 const machines=await sql`select count(*) filter(where archived_at is null)::int as total,
  count(*) filter(where status='available' and archived_at is null)::int as available,
  count(*) filter(where status in ('rented','assigned') and archived_at is null)::int as in_use,
  count(*) filter(where status='maintenance' and archived_at is null)::int as maintenance
  from rental_machines where organization_id=${business.organization_id} and rental_business_id=${businessId}`;
 const todayRow=await sql`select to_char((now() at time zone 'America/Bogota')::date,'YYYY-MM-DD') as today,
  extract(dow from now() at time zone 'America/Bogota')::int as weekday,
  extract(hour from now() at time zone 'America/Bogota')::int as hour`;
 const candidateToday=String(todayRow?.today||'');
 const today=/^\\d{4}-\\d{2}-\\d{2}$/.test(candidateToday)?candidateToday:todayInBogota();
 parseDay(today);
 const weekdayValue=Number(todayRow?.weekday),hourValue=Number(todayRow?.hour);
 const weekday=Number.isInteger(weekdayValue)&&weekdayValue>=0&&weekdayValue<=6?weekdayValue:parseDay(today).getUTCDay();
 const currentHour=Number.isInteger(hourValue)&&hourValue>=0&&hourValue<=23?hourValue:new Date().getUTCHours();
 const activeStatuses=['delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived','worker_en_route','worker_arrived'];
 const completedStatuses=['collected','inspected','available'];
 const validOrders=orders.filter(o=>o.created_at&&Number.isFinite(new Date(o.created_at).getTime()));
 const valid=validOrders.filter(o=>o.status!=='cancelled');
 const active=validOrders.filter(o=>activeStatuses.includes(o.status));
 const completed=validOrders.filter(o=>completedStatuses.includes(o.status));
 const paid=validOrders.filter(o=>o.payment_status==='paid');
 const totalValue=valid.filter(o=>o.payment_status!=='refunded').reduce((s,o)=>s+money(o.amount)+money(o.delivery_fee),0);
 const collectedValue=paid.reduce((s,o)=>s+money(o.amount)+money(o.delivery_fee),0);
 const customers=new Set(orders.map(o=>String(o.phone||'').replace(/\D/g,'')).filter(Boolean)).size;
 const hourly=Array.from({length:24},(_,h)=>({label:String(h).padStart(2,'0')+':00',actual:0}));
 const weekStart=shiftDay(today,-((weekday+6)%7));
 const week=Array.from({length:7},(_,i)=>({date:shiftDay(weekStart,i),label:['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'][i],actual:0}));
 const weeks=Array.from({length:12},(_,i)=>{const start=shiftDay(weekStart,-7*(11-i));return {start,end:shiftDay(start,6),label:parseDay(start).toLocaleDateString('es-CO',{day:'2-digit',month:'short',timeZone:'UTC'}),actual:0}});
 const monthStart=today.slice(0,8)+'01';
 const monthEnd=shiftDay(shiftDay(monthStart,32).slice(0,8)+'01',-1);
 const month=[];
 for(let d=monthStart;d<=monthEnd;d=shiftDay(d,1))month.push({date:d,label:d.slice(8,10),actual:0});
 const yearMap=new Map();
 const year=Array.from({length:12},(_,i)=>{const d=new Date(today+'T12:00:00Z');d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-(11-i));const key=dayKey(d).slice(0,7);const item={month:key,label:['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'][d.getUTCMonth()],actual:0};yearMap.set(key,item);return item});
 const machineMap=new Map();
 for(const o of validOrders){
  if(o.status==='cancelled')continue;
  const d=new Date(o.created_at),day=new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:TZ,hour:'2-digit',hourCycle:'h23'}).format(d));
  if(day===today&&hour<=currentHour)hourly[hour].actual++;
  const w=week.find(x=>x.date===day);if(w)w.actual++;
  const wi=weeks.find(x=>day>=x.start&&day<=x.end);if(wi)wi.actual++;
  const m=month.find(x=>x.date===day);if(m)m.actual++;
  const y=yearMap.get(day.slice(0,7));if(y)y.actual++;
  if(o.asset_code){const item=machineMap.get(o.asset_code)||{name:o.asset_code,count:0,revenue:0};item.count++;if(o.payment_status!=='refunded')item.revenue+=money(o.amount)+money(o.delivery_fee);machineMap.set(o.asset_code,item)}
 }
 const topMachines=[...machineMap.values()].sort((a,b)=>b.count-a.count).slice(0,8);
 const [repeat]=await sql`select count(*)::int as total from(select phone from rental_orders where rental_business_id=${businessId} and nullif(phone,'') is not null group by phone having count(*)>1) q`;
 const [duration]=await sql`select coalesce(avg(hours),0)::numeric(10,1) as average_hours from rental_orders where rental_business_id=${businessId} and status<>'cancelled'`;
 return res.status(200).json({business:{id:business.id,name:business.name},generated_at:new Date().toISOString(),
  kpis:{orders:valid.length,active:active.length,completed:completed.length,cancelled:validOrders.filter(o=>o.status==='cancelled').length,paid:paid.length,total_value:totalValue,collected_value:collectedValue,customers,repeat_customers:Number(repeat.total)||0,average_hours:Number(duration.average_hours)||0,machines:Number(machines.total)||0,available:Number(machines.available)||0,in_use:Number(machines.in_use)||0,maintenance:Number(machines.maintenance)||0},
  periods:{today:hourly,week,weeks,month,year},top_machines:topMachines});
});