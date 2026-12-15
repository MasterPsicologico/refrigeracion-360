import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { ensureRentalSchema } from '../_lib/rental-schema.js';
import { handler, requireUser, admin } from '../_lib/auth.js';
import { validateRentalOrder, cleanText, nextRentalStatus } from '../_lib/rental-domain.js';

export default handler(async(req,res)=>{
 if(!['GET','POST','PATCH'].includes(req.method)){res.setHeader('Allow','GET, POST, PATCH');return res.status(405).json({error:'Método no permitido.'})}
 await ensureSchema();await ensureRentalSchema();
 const user=await requireUser(req);await admin(user);const sql=db();
 if(req.method==='GET'){
  const [settings]=await sql`select * from rental_settings where organization_id=${user.organization_id}`;
  const machines=await sql`select * from rental_machines where organization_id=${user.organization_id} order by asset_code`;
  const orders=await sql`select r.*,m.asset_code as machine_code,du.full_name as delivery_worker_name,pu.full_name as pickup_worker_name
    ,(select coalesce(json_agg(json_build_object('event_type',e.event_type,'from_status',e.from_status,'to_status',e.to_status,'details',e.details,'created_at',e.created_at) order by e.created_at asc),'[]'::json) from rental_order_events e where e.rental_order_id=r.id and e.organization_id=r.organization_id) as events\n   from rental_orders r left join rental_machines m on m.id=r.machine_id
   left join users du on du.id=r.delivery_worker_id left join users pu on pu.id=r.pickup_worker_id
   where r.organization_id=${user.organization_id} order by r.created_at desc limit 250`;
  return res.status(200).json({settings,machines,orders});
 }
 if(req.method==='POST'){
  const body=req.body||{};
  if(body.action==='machine'){
   const code=cleanText(body.asset_code,40).toUpperCase();
   if(!/^[A-Z0-9-]{2,40}$/.test(code))return res.status(400).json({error:'El código de lavadora debe tener entre 2 y 40 caracteres.'});
   const [machine]=await sql`insert into rental_machines(organization_id,asset_code,brand,model,serial_number,location,notes)
    values(${user.organization_id},${code},${cleanText(body.brand,80)},${cleanText(body.model,80)},${cleanText(body.serial_number,100)||null},${cleanText(body.location,160)},${cleanText(body.notes,1000)})
    returning *`;
   return res.status(201).json({machine});
  }
  let order;try{order=validateRentalOrder(body)}catch(e){return res.status(400).json({error:e.message})}
  const [settings]=await sql`select * from rental_settings where organization_id=${user.organization_id}`;
  if(order.hours<Number(settings.minimum_hours))return res.status(400).json({error:'El alquiler mínimo es de '+settings.minimum_hours+' horas.'});
  const [created]=await sql`insert into rental_orders(organization_id,customer_name,phone,address,city,hours,amount,delivery_fee,start_at,notes,created_by)
   values(${user.organization_id},${order.customer_name},${order.phone},${order.address},${order.city},${order.hours},${order.amount},${settings.delivery_fee},${order.start_at},${order.notes},${user.id}) returning *`;
  await sql`insert into rental_order_events(organization_id,rental_order_id,actor_id,event_type,to_status,details)
   values(${user.organization_id},${created.id},${user.id},'created',${created.status},${sql.json({hours:order.hours,amount:order.amount})})`;
  return res.status(201).json({order:created});
 }
 const body=req.body||{},id=cleanText(body.id,64),action=cleanText(body.action,40);
 if(!/^[0-9a-f-]{36}$/i.test(id))return res.status(400).json({error:'Orden no válida.'});
 const [current]=await sql`select * from rental_orders where id=${id} and organization_id=${user.organization_id}`;
 if(!current)return res.status(404).json({error:'Alquiler no encontrado.'});
 if(action==='assign_machine'){
  const machineId=cleanText(body.machine_id,64);
  const updated=await sql.begin(async tx=>{
   const [machine]=await tx`select * from rental_machines where id=${machineId} and organization_id=${user.organization_id} and status='available' for update`;
   if(!machine)throw Object.assign(new Error('La lavadora no existe o no está disponible.'),{status:409});
   const [order]=await tx`update rental_orders set machine_id=${machine.id},status='washer_assigned',updated_at=now() where id=${id} and organization_id=${user.organization_id} and status in ('received','confirmed') returning *`;
   if(!order)throw Object.assign(new Error('La orden cambió de estado. Actualiza e inténtalo de nuevo.'),{status:409});
   await tx`update rental_machines set status='assigned',updated_at=now() where id=${machine.id}`;
   await tx`insert into rental_order_events(organization_id,rental_order_id,actor_id,event_type,from_status,to_status,details) values(${user.organization_id},${id},${user.id},'machine_assigned',${current.status},'washer_assigned',${tx.json({machine_id:machine.id,asset_code:machine.asset_code})})`;
   return order;
  });
  return res.status(200).json({order:updated});
 }
 if(action==='assign_worker'||action==='assign_pickup_worker'){
  const workerId=cleanText(body.worker_id,64),pickup=action==='assign_pickup_worker';
  const [worker]=await sql`select id from users where id=${workerId} and organization_id=${user.organization_id} and active=true and role in ('technician','admin','owner')`;
  if(!worker)return res.status(400).json({error:'Trabajador no válido.'});
  const next=pickup?'pickup_worker_assigned':current.status;
  const updated=pickup
   ?(await sql`update rental_orders set pickup_worker_id=${workerId},status=${next},updated_at=now() where id=${id} and organization_id=${user.organization_id} returning *`)[0]
   :(await sql`update rental_orders set delivery_worker_id=${workerId},updated_at=now() where id=${id} and organization_id=${user.organization_id} returning *`)[0];
  await sql`insert into rental_order_events(organization_id,rental_order_id,actor_id,event_type,from_status,to_status,details) values(${user.organization_id},${id},${user.id},${action},${current.status},${next},${sql.json({worker_id:workerId})})`;
  return res.status(200).json({order:updated});
 }
 if(action==='mark_paid'){
  const [updated]=await sql`update rental_orders set payment_status='paid',updated_at=now() where id=${id} and organization_id=${user.organization_id} returning *`;
  await sql`insert into rental_order_events(organization_id,rental_order_id,actor_id,event_type,from_status,to_status) values(${user.organization_id},${id},${user.id},'payment_received',${current.status},${current.status})`;
  return res.status(200).json({order:updated});
 }
 if(action==='machine_status'){
  if(!['available','maintenance','inactive'].includes(body.status))return res.status(400).json({error:'Estado de lavadora no permitido.'});
  if(['rented','assigned'].includes((await sql`select status from rental_machines where id=${current.machine_id} and organization_id=${user.organization_id}`)[0]?.status))return res.status(409).json({error:'No puedes liberar una lavadora que está asignada o alquilada.'});
  return res.status(400).json({error:'Actualiza el estado desde el inventario de lavadoras.'});
 }
 if(['dispatch','arrive','deliver'].includes(action)&&!current.delivery_worker_id)return res.status(409).json({error:'Asigna un trabajador de entrega antes de avanzar.'});
 if(['dispatch','arrive','deliver'].includes(action)&&!current.machine_id)return res.status(409).json({error:'Asigna una lavadora antes de programar la entrega.'});
 if(['dispatch_pickup','arrive_pickup','collect'].includes(action)&&!current.pickup_worker_id)return res.status(409).json({error:'Asigna un trabajador para la recogida.'});
 let next;try{next=nextRentalStatus(current.status,action)}catch(e){return res.status(409).json({error:e.message})}
 const pickupAt=action==='schedule_pickup'?new Date(body.pickup_at):null;
 if(action==='schedule_pickup'&&(!body.pickup_at||Number.isNaN(pickupAt.getTime())||pickupAt.getTime()<=Date.now()))return res.status(400).json({error:'Selecciona una fecha futura para la recogida.'});
 const [updated]=await sql`update rental_orders set status=${next},delivered_at=case when ${next}='delivered' then now() else delivered_at end,pickup_at=case when ${next}='pickup_scheduled' then ${pickupAt} else pickup_at end,collected_at=case when ${next}='collected' then now() else collected_at end,updated_at=now() where id=${id} and organization_id=${user.organization_id} returning *`;
 if(next==='delivered'&&current.machine_id)await sql`update rental_machines set status='rented',updated_at=now() where id=${current.machine_id} and organization_id=${user.organization_id} and status='assigned'`;
 if(next==='available'&&current.machine_id)await sql`update rental_machines set status='available',cumulative_rental_hours=cumulative_rental_hours+${current.hours},updated_at=now() where id=${current.machine_id} and organization_id=${user.organization_id}`;
 if(next==='cancelled'&&current.machine_id)await sql`update rental_machines set status='available',updated_at=now() where id=${current.machine_id} and organization_id=${user.organization_id} and status='assigned'`;
 await sql`insert into rental_order_events(organization_id,rental_order_id,actor_id,event_type,from_status,to_status) values(${user.organization_id},${id},${user.id},${action},${current.status},${next})`;
 return res.status(200).json({order:updated});
});
