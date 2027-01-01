import { db } from '../../_lib/db.js';
import { ensureSchema } from '../../_lib/schema.js';
import { handler, requireUser, requirePermission } from '../../_lib/auth.js';
import {requirePlatformSuperAdmin} from '../../_lib/platform-access.js';

const TIME_ZONE='America/Bogota';
const validDate=value=>/^\\d{4}-\\d{2}-\\d{2}$/.test(String(value||''))&&
  !Number.isNaN(new Date(String(value)+'T00:00:00.000Z').getTime())&&
  new Date(String(value)+'T00:00:00.000Z').toISOString().slice(0,10)===value;

export default handler(async(req,res)=>{
  if(req.method!=='GET')return res.status(405).json({error:'Método no permitido.'});
  await ensureSchema();
  const me=await requireUser(req);
  if(me.role!=='technician')await requirePlatformSuperAdmin(me);
  await requirePermission(me,'orders.view');
  const orderId=String(req.query?.id||'');
  const date=String(req.query?.date||'');
  const duration=Math.max(30,Math.min(480,Number(req.query?.duration_minutes)||60));
  if(!validDate(date))return res.status(400).json({error:'Indica una fecha válida.'});
  const sql=db();
  const [order]=await sql`select id,assigned_to from service_orders where id=${orderId} and organization_id=${me.organization_id}`;
  if(!order)return res.status(404).json({error:'Orden no encontrada.'});
  if(!order.assigned_to)return res.status(409).json({error:'Asigna un técnico antes de consultar disponibilidad.'});
  if(me.role==='technician'&&order.assigned_to!==me.id)return res.status(403).json({error:'Esta orden no está asignada a tu usuario.'});

  const weekday=new Date(date+'T12:00:00Z').getUTCDay();
  const hours=await sql`select start_time::text,end_time::text from technician_working_hours
    where organization_id=${me.organization_id} and user_id=${order.assigned_to}
      and weekday=${weekday} and active=true order by start_time`;
  if(!hours.length)return res.json({date,timezone:TIME_ZONE,duration_minutes:duration,slots:[],message:'El técnico no tiene horario laboral configurado para este día.'});

  const dayStart=await sql`select (${date}::date::timestamp at time zone ${TIME_ZONE}) as starts_at,
    ((${date}::date+1)::timestamp at time zone ${TIME_ZONE}) as ends_at`;
  const start=dayStart[0].starts_at,end=dayStart[0].ends_at;
  const blocks=await sql`select starts_at,ends_at,reason from technician_schedule_blocks
    where organization_id=${me.organization_id} and user_id=${order.assigned_to}
      and starts_at<${end} and ends_at>${start}`;
  const booked=await sql`select id,scheduled_at as starts_at,scheduled_at+(${duration}::text||' minutes')::interval as ends_at
    from service_orders where organization_id=${me.organization_id} and assigned_to=${order.assigned_to}
      and id<>${orderId} and scheduled_at>=${start} and scheduled_at<${end}
      and status not in ('Cancelada','Cancelado','Completada','Finalizada')`;
  const pending=await sql`select
    coalesce(p.proposed_start_at,(p.proposed_date::date+split_part(p.time_window,'-',1)::time) at time zone ${TIME_ZONE}) as starts_at,
    coalesce(p.proposed_end_at,(p.proposed_date::date+split_part(p.time_window,'-',2)::time) at time zone ${TIME_ZONE}) as ends_at
   from appointment_proposals p where p.organization_id=${me.organization_id} and p.order_id<>${orderId}
    and p.proposed_date=${date} and p.state in ('waiting_customer','waiting_technician','confirmed')`;
  const now=await sql`select now() as value`;
  const slots=[];
  for(const h of hours){
    const range=await sql`select (${date}::date+${h.start_time}::time) at time zone ${TIME_ZONE} as starts_at,
      (${date}::date+${h.end_time}::time) at time zone ${TIME_ZONE} as ends_at`;
    const from=new Date(range[0].starts_at).getTime(),to=new Date(range[0].ends_at).getTime();
    for(let t=from;t+duration*60000<=to;t+=30*60000){
      const finish=t+duration*60000;
      const overlaps=(a,b)=>t<new Date(b).getTime()&&finish>new Date(a).getTime();
      const block=blocks.find(x=>overlaps(x.starts_at,x.ends_at));
      const occupied=booked.some(x=>overlaps(x.starts_at,x.ends_at));
      const proposed=pending.some(x=>overlaps(x.starts_at,x.ends_at));
      if(t<=new Date(now[0].value).getTime()||block||occupied||proposed)continue;
      slots.push({start_at:new Date(t).toISOString(),end_at:new Date(finish).toISOString(),
        label:new Intl.DateTimeFormat('es-CO',{timeZone:TIME_ZONE,hour:'2-digit',minute:'2-digit',hour12:true}).format(new Date(t))});
    }
  }
  return res.json({date,timezone:TIME_ZONE,duration_minutes:duration,slots});
});
