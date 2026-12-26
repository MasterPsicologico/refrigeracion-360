import {db} from '../../_lib/db.js';
import {handler,requireUser,only} from '../../_lib/auth.js';
import {requirePlatformSuperAdmin} from '../../_lib/platform-access.js';

const TZ='America/Bogota';
const dayKey=d=>d.toISOString().slice(0,10);
const parseDay=s=>{const d=new Date(String(s||'')+'T12:00:00Z');if(Number.isNaN(d.getTime()))throw new Error('Fecha global inválida para las gráficas.');return d};
const shiftDay=(s,n)=>{const d=parseDay(s);d.setUTCDate(d.getUTCDate()+n);return dayKey(d)};
const todayInBogota=()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()),v=t=>p.find(x=>x.type===t)?.value;return v('year')+'-'+v('month')+'-'+v('day')};

export default handler(async(req,res)=>{
 if(!only(req,res,'GET'))return;
 const user=await requireUser(req);
 await requirePlatformSuperAdmin(user);
 const sql=db();
 const [services]=await sql`select count(*)::int as total from service_orders`;
 const [rentals]=await sql`select count(*)::int as total from rental_orders where status<>'cancelled'`;
 const [orgs]=await sql`select count(*)::int as total from organizations`;
 const [businesses]=await sql`select count(*)::int as total from rental_businesses where active=true`;
 const activity=await sql`select (created_at at time zone 'America/Bogota')::date::text as day,
  extract(hour from created_at at time zone 'America/Bogota')::int as hour,count(*)::int as total
  from(
   select created_at from service_orders where created_at>=now()-interval '400 days'
   union all
   select created_at from rental_orders where status<>'cancelled' and created_at>=now()-interval '400 days'
  ) all_activity group by 1,2 order by 1,2`;
 const [clock]=await sql`select to_char((now() at time zone 'America/Bogota')::date,'YYYY-MM-DD') as today,
  extract(dow from now() at time zone 'America/Bogota')::int as weekday,
  extract(hour from now() at time zone 'America/Bogota')::int as hour`;
 const rawToday=String(clock?.today||''),today=/^\\d{4}-\\d{2}-\\d{2}$/.test(rawToday)?rawToday:todayInBogota();
 parseDay(today);
 const weekday=Number.isInteger(Number(clock?.weekday))?Number(clock.weekday):parseDay(today).getUTCDay();
 const hour=Number.isInteger(Number(clock?.hour))?Math.max(0,Math.min(23,Number(clock.hour))):new Date().getUTCHours();
 const daily=new Map(),hourlyMap=new Map();
 for(const row of activity){const key=String(row.day).slice(0,10),h=Number(row.hour),n=Number(row.total)||0;daily.set(key,(daily.get(key)||0)+n);hourlyMap.set(key+'|'+h,n)}
 const hours=Array.from({length:24},(_,h)=>({label:String(h).padStart(2,'0')+':00',actual:h<=hour?(hourlyMap.get(today+'|'+h)||0):null,predicted:null}));
 const weekStart=shiftDay(today,-((weekday+6)%7));
 const week=Array.from({length:7},(_,i)=>{const date=shiftDay(weekStart,i);return {date,label:['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'][i],actual:daily.get(date)||0}});
 const monthStart=today.slice(0,8)+'01',monthEnd=shiftDay(shiftDay(monthStart,32).slice(0,8)+'01',-1),month=[];
 for(let d=monthStart;d<=monthEnd;d=shiftDay(d,1))month.push({date:d,label:d.slice(8,10),actual:daily.get(d)||0});
 const names=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
 const current=parseDay(today.slice(0,7)+'-01');
 const year=Array.from({length:12},(_,i)=>{const d=new Date(current);d.setUTCMonth(d.getUTCMonth()-(11-i));const key=dayKey(d).slice(0,7);return {month:key,label:names[d.getUTCMonth()],actual:[...daily].filter(([day])=>day.startsWith(key)).reduce((sum,[,n])=>sum+n,0)}});
 const [companyRows]=await sql`with service as(
  select organization_id,count(*)::int as total from service_orders group by organization_id
 ), rental as(
  select organization_id,count(*)::int as total from rental_orders where status<>'cancelled' group by organization_id
 ) select o.id,o.name,coalesce(s.total,0)::int as service_orders,coalesce(r.total,0)::int as rental_orders
  from organizations o left join service s on s.organization_id=o.id left join rental r on r.organization_id=o.id
  order by (coalesce(s.total,0)+coalesce(r.total,0)) desc,o.name limit 30`;
 return res.json({
  generated_at:new Date().toISOString(),
  summary:{organizations:Number(orgs.total)||0,rental_businesses:Number(businesses.total)||0,service_orders:Number(services.total)||0,rental_orders:Number(rentals.total)||0,total_orders:(Number(services.total)||0)+(Number(rentals.total)||0)},
  prediction:{available:false,peakHour:null,peakDemand:null,modelVersion:'global-observed-v1',calibrationSamples:0,mae:0,accuracy:0,evaluatedForecasts:0,historySamples:activity.reduce((n,x)=>n+Number(x.total||0),0),confidence:'global'},
  periods:{today:hours,week,month,year},
  data:{ordersIn400Days:activity.reduce((n,x)=>n+Number(x.total||0),0),hasYearHistory:year.some(x=>x.actual>0)},
  companies:companyRows
 });
});
