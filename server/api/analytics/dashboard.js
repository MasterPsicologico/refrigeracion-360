import {db} from '../_lib/db.js';
import {handler,requireUser,admin,only} from '../_lib/auth.js';
import {dashboardScopeFor} from '../_lib/dashboard-scope.js';
import {listRentalBusinesses} from '../_lib/rental-access.js';

const TZ='America/Bogota';
const dayKey=d=>d.toISOString().slice(0,10);
const parseDay=s=>new Date(String(s)+'T12:00:00Z');
const shiftDay=(s,n)=>{const d=parseDay(s);d.setUTCDate(d.getUTCDate()+n);return dayKey(d)};
const todayInBogota=()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()),v=t=>p.find(x=>x.type===t)?.value;return v('year')+'-'+v('month')+'-'+v('day')};

export default handler(async(req,res)=>{
 if(!only(req,res,'GET'))return;
 const me=await requireUser(req);
 await admin(me);
 const scope=dashboardScopeFor(me);
 if(scope==='none')return res.status(403).json({error:'No tienes permisos para consultar estas estadísticas.'});
 const sql=db();
 const businesses=await listRentalBusinesses(me);
 const managedBusinesses=scope==='managed_rentals'?businesses.filter(b=>b.membership_role==='admin'):businesses;
 const [clock]=await sql`select to_char((now() at time zone 'America/Bogota')::date,'YYYY-MM-DD') as today,
  extract(hour from now() at time zone 'America/Bogota')::int as hour,
  extract(dow from now() at time zone 'America/Bogota')::int as weekday`;
 const rawToday=String(clock?.today||''),today=/^\d{4}-\d{2}-\d{2}$/.test(rawToday)?rawToday:todayInBogota();
 const currentHour=Math.max(0,Math.min(23,Number(clock?.hour)||0));
 const weekday=Number.isInteger(Number(clock?.weekday))?Number(clock.weekday):parseDay(today).getUTCDay();
 // Admins are restricted to active admin memberships. Organization owners see
 // only rentals in their own organization. General service orders are excluded.
 const activity=await sql`select (r.created_at at time zone 'America/Bogota')::date::text as day,
  extract(hour from r.created_at at time zone 'America/Bogota')::int as hour,
  count(*)::int as total
  from rental_orders r
  where r.organization_id=${me.organization_id}
   and r.status<>'cancelled'
   and r.created_at>=now()-interval '400 days'
   and (
    ${scope==='organization_rentals'}
    or exists(select 1 from rental_business_members bm
      where bm.rental_business_id=r.rental_business_id
       and bm.organization_id=r.organization_id
       and bm.user_id=${me.id}
       and bm.active=true and bm.role='admin')
   )
  group by 1,2 order by 1,2`;
 const countMap=new Map(activity.map(x=>[String(x.day).slice(0,10)+'|'+Number(x.hour),Number(x.total)||0]));
 const dailyMap=new Map();
 for(const x of activity){const day=String(x.day).slice(0,10);dailyMap.set(day,(dailyMap.get(day)||0)+Number(x.total||0))}
 const hours=Array.from({length:24},(_,hour)=>({label:String(hour).padStart(2,'0')+':00',actual:hour<=currentHour?(countMap.get(today+'|'+hour)||0):null,predicted:null}));
 const weekStart=shiftDay(today,-((weekday+6)%7));
 const week=Array.from({length:7},(_,i)=>{const date=shiftDay(weekStart,i);return {date,label:['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'][i],actual:dailyMap.get(date)||0}});
 const monthStart=today.slice(0,8)+'01',monthEnd=shiftDay(shiftDay(monthStart,32).slice(0,8)+'01',-1),month=[];
 for(let day=monthStart;day<=monthEnd;day=shiftDay(day,1))month.push({date:day,label:day.slice(8,10),actual:dailyMap.get(day)||0});
 const monthNames=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
 const currentMonth=parseDay(today.slice(0,7)+'-01');
 const year=Array.from({length:12},(_,i)=>{const d=new Date(currentMonth);d.setUTCMonth(d.getUTCMonth()-(11-i));const start=dayKey(d),end=shiftDay(shiftDay(start,32).slice(0,8)+'01',-1);let total=0;for(let day=start;day<=end;day=shiftDay(day,1))total+=dailyMap.get(day)||0;return {label:monthNames[d.getUTCMonth()],month:start.slice(0,7),actual:total}});
 const total=activity.reduce((sum,row)=>sum+Number(row.total||0),0);
 return res.json({
  timezone:TZ,today,currentHour,business_scope:scope,
  summary:{businesses:managedBusinesses.length},
  periods:{today:hours,week,month,year},
  prediction:{available:false,peakHour:null,peakDemand:null,modelVersion:'business-isolated-observed-v1',calibrationSamples:0,mae:0,accuracy:0,evaluatedForecasts:0,historySamples:total,confidence:'no disponible'},
  data:{ordersIn400Days:total,hasYearHistory:year.some(x=>x.actual>0)}
 });
});
