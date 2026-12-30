import {db} from './_lib/db.js';
import {ensureSchema} from './_lib/schema.js';
import {ensureRentalSchema} from './_lib/rental-schema.js';
import {handler,requireUser,requirePermission} from './_lib/auth.js';
export default handler(async(req,res)=>{
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'Método no permitido.'})}
 await ensureSchema();
 await ensureRentalSchema();
 const me=await requireUser(req);
 if(me.role==='admin')return res.status(403).json({error:'El Centro de Control Empresarial de organización no está disponible para administradores de una empresa de alquiler. Consulta las gráficas de tus empresas vinculadas.'});
 if(me.role!=='owner')return res.status(403).json({error:'Este tablero está disponible para el propietario de la organización.'});
 await requirePermission(me,'orders.view');
 const sql=db(),org=me.organization_id;
 const [summary]=await sql`select
  count(*)::int as total_orders,
  count(*) filter(where status in ('Terminado','Pagado'))::int as completed_orders,
  count(*) filter(where status='Pendiente')::int as pending_orders,
  count(*) filter(where status='Cancelado')::int as cancelled_orders,
  count(*) filter(where status not in ('Terminado','Pagado','Cancelado'))::int as active_orders,
  count(distinct nullif(regexp_replace(phone,'\\D','','g'),''))::int as unique_customers,
  coalesce(sum(quoted_amount) filter(where status in ('Terminado','Pagado')),0)::numeric(14,2) as closed_quoted_value,
  coalesce(sum(quoted_amount),0)::numeric(14,2) as total_quoted_value,
  coalesce(avg(quoted_amount) filter(where status in ('Terminado','Pagado') and quoted_amount>0),0)::numeric(14,2) as average_ticket,
  coalesce(avg(extract(epoch from (updated_at-created_at))/3600) filter(where status in ('Terminado','Pagado') and updated_at>=created_at),0)::numeric(14,2) as average_resolution_hours
 from service_orders where organization_id=${org}`;
 const [payment]=await sql`select
  coalesce(sum(total_amount) filter(where status='verified'),0)::numeric(14,2) as verified_collections,
  coalesce(sum(total_amount) filter(where status='reported'),0)::numeric(14,2) as reported_unverified,
  count(*) filter(where status='verified')::int as verified_payment_count
 from service_payment_records where organization_id=${org}`;
 const [commissions]=await sql`select
  coalesce(sum(commission_amount) filter(where status='pending'),0)::numeric(14,2) as pending_commissions,
  coalesce(sum(commission_amount) filter(where status='settled'),0)::numeric(14,2) as settled_commissions
 from platform_commission_entries where organization_id=${org}`;
 const trend=await sql`select to_char(month_start,'YYYY-MM') as month,
  coalesce(order_count,0)::int as orders,coalesce(completed_count,0)::int as completed,
  coalesce(closed_value,0)::numeric(14,2) as closed_value
 from generate_series(date_trunc('month',now())-interval '11 months',date_trunc('month',now()),interval '1 month') g(month_start)
 left join lateral(
  select count(*) as order_count,count(*) filter(where status in ('Terminado','Pagado')) as completed_count,
   sum(quoted_amount) filter(where status in ('Terminado','Pagado')) as closed_value
  from service_orders where organization_id=${org} and created_at>=g.month_start and created_at<g.month_start+interval '1 month'
 ) x on true order by month_start`;
 const statuses=await sql`select status,count(*)::int as count from service_orders where organization_id=${org} group by status order by count desc`;
 const services=await sql`select coalesce(nullif(service_type,''),'Sin categoría') as name,count(*)::int as count,
  coalesce(sum(quoted_amount) filter(where status in ('Terminado','Pagado')),0)::numeric(14,2) as closed_value
 from service_orders where organization_id=${org} group by 1 order by count desc limit 8`;
 const technicians=await sql`select u.id,u.full_name,count(o.id)::int as assigned_orders,
  count(o.id) filter(where o.status in ('Terminado','Pagado'))::int as completed_orders,
  count(o.id) filter(where o.status='Cancelado')::int as cancelled_orders,
  coalesce(sum(o.quoted_amount) filter(where o.status in ('Terminado','Pagado')),0)::numeric(14,2) as closed_value
 from users u left join service_orders o on o.assigned_to=u.id and o.organization_id=u.organization_id
 where u.organization_id=${org} and u.role='technician' and u.active=true
 group by u.id,u.full_name order by completed_orders desc,assigned_orders desc limit 10`;
 const rentalOrders=await sql`select r.id,r.customer_name,r.phone,r.status,r.created_at,
  (r.amount+coalesce(r.delivery_fee,0))::numeric(14,2) as quoted_amount,
  r.delivery_worker_id as assigned_to,du.full_name as assigned_to_name,
  r.payment_status,r.delivered_at,r.collected_at
  from rental_orders r left join users du on du.id=r.delivery_worker_id
  where r.organization_id=${org} and r.created_at>=now()-interval '1 year'
  order by r.created_at desc`;
 const [repeat]=await sql`select count(*)::int as repeat_customers from(
  select phone from service_orders where organization_id=${org} and nullif(phone,'') is not null group by phone having count(*)>1
 ) c`;
 const [balances]=await sql`select coalesce(sum(greatest(o.quoted_amount-coalesce(p.total_amount,0),0)),0)::numeric(14,2) as estimated_receivable
 from service_orders o left join service_payment_records p on p.order_id=o.id and p.organization_id=o.organization_id and p.status='verified'
 where o.organization_id=${org} and o.status in ('Terminado','Pagado')`;
 return res.status(200).json({summary,payment,commissions,trend,statuses,services,technicians,rental_orders:rentalOrders,repeat_customers:repeat.repeat_customers,estimated_receivable:balances.estimated_receivable,expense_tracking_available:false,generated_at:new Date().toISOString()});
});
