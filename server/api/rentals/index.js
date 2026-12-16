import {db} from '../_lib/db.js';
import {ensureSchema} from '../_lib/schema.js';
import {ensureRentalSchema} from '../_lib/rental-schema.js';
import {handler,requireUser,only} from '../_lib/auth.js';
import {rentalBusinessAccess} from '../_lib/rental-access.js';
import {validateRentalOrder,cleanText,nextRentalStatus} from '../_lib/rental-domain.js';
export default handler(async(req,res)=>{
 if(!['GET','POST','PATCH'].includes(req.method)){res.setHeader('Allow','GET, POST, PATCH');return res.status(405).json({error:'Método no permitido.'})}
 await ensureSchema();await ensureRentalSchema();
 const user=await requireUser(req),sql=db();
 const requestedId=cleanText(req.query?.business_id||req.body?.business_id,64);
 const access=await rentalBusinessAccess(user,requestedId),business=access.business,businessId=business.id,canManage=access.canManage;
 if(req.method==='GET'){
  const [settings]=await sql`select * from rental_settings where organization_id=${business.organization_id} and rental_business_id=${businessId}`;
  const machines=canManage
   ?await sql`select * from rental_machines where organization_id=${business.organization_id} and rental_business_id=${businessId} order by asset_code`
   :await sql`select * from rental_machines where organization_id=${business.organization_id} and rental_business_id=${businessId} and id in (select machine_id from rental_orders where rental_business_id=${businessId} and (delivery_worker_id=${user.id} or pickup_worker_id=${user.id})) order by asset_code`;
  const orders=canManage
   ?await sql`select r.*,m.asset_code as machine_code,du.full_name as delivery_worker_name,pu.full_name as pickup_worker_name,
     (select coalesce(json_agg(json_build_object('event_type',e.event_type,'from_status',e.from_status,'to_status',e.to_status,'details',e.details,'created_at',e.created_at) order by e.created_at asc),'[]'::json)
      from rental_order_events e where e.rental_order_id=r.id and e.rental_business_id=r.rental_business_id) as events
     from rental_orders r left join rental_machines m on m.id=r.machine_id
     left join users du on du.id=r.delivery_worker_id left join users pu on pu.id=r.pickup_worker_id
     where r.organization_id=${business.organization_id} and r.rental_business_id=${businessId} order by r.created_at desc limit 250`
   :await sql`select r.*,m.asset_code as machine_code,du.full_name as delivery_worker_name,pu.full_name as pickup_worker_name,
     (select coalesce(json_agg(json_build_object('event_type',e.event_type,'from_status',e.from_status,'to_status',e.to_status,'details',e.details,'created_at',e.created_at) order by e.created_at asc),'[]'::json)
      from rental_order_events e where e.rental_order_id=r.id and e.rental_business_id=r.rental_business_id) as events
     from rental_orders r left join rental_machines m on m.id=r.machine_id
     left join users du on du.id=r.delivery_worker_id left join users pu on pu.id=r.pickup_worker_id
     where r.organization_id=${business.organization_id} and r.rental_business_id=${businessId}
      and (r.delivery_worker_id=${user.id} or r.pickup_worker_id=${user.id}) order by r.created_at desc limit 250`;
  const workers=await sql`select u.id,u.full_name,u.username,m.role as business_role
   from rental_business_members m join users u on u.id=m.user_id
   where m.rental_business_id=${businessId} and m.active=true and u.active=true and (${canManage} or u.id=${user.id}) order by u.full_name`;
  return res.status(200).json({business:{id:business.id,name:business.name,membership_role:access.role},canManage,settings,machines,orders,workers});
 }
 if(req.method==='POST'){
  if(!canManage)return res.status(403).json({error:'Solo los administradores de esta empresa pueden registrar alquileres o inventario.'});
  const body=req.body||{};
  if(body.action==='machine'){
   const code=cleanText(body.asset_code,40).toUpperCase();
   if(!/^[A-Z0-9-]{2,40}$/.test(code))return res.status(400).json({error:'El código de lavadora debe tener entre 2 y 40 caracteres.'});
   const [machine]=await sql`insert into rental_machines(organization_id,rental_business_id,asset_code,brand,model,serial_number,location,notes)
    values(${business.organization_id},${businessId},${code},${cleanText(body.brand,80)},${cleanText(body.model,80)},${cleanText(body.serial_number,100)||null},${cleanText(body.location,160)},${cleanText(body.notes,1000)}) returning *`;
   return res.status(201).json({machine});
  }
  if(body.action==='bulk_machines'){
   const count=Number(body.count);
   if(!Number.isInteger(count)||count<1||count>500)return res.status(400).json({error:'Indica una cantidad entre 1 y 500 lavadoras.'});
   const created=await sql.begin(async tx=>{
    const [locked]=await tx`select id from rental_businesses where id=${businessId} and organization_id=${business.organization_id} for update`;
    if(!locked)throw Object.assign(new Error('Empresa no encontrada.'),{status:404});
    const rows=await tx`select asset_code from rental_machines where rental_business_id=${businessId} and asset_code ~ '^LAV-[0-9]+
  const [settings]=await sql`select * from rental_settings where organization_id=${business.organization_id} and rental_business_id=${businessId}`;
  if(!settings)return res.status(409).json({error:'La empresa aún no tiene configuradas sus tarifas.'});
  if(order.hours<Number(settings.minimum_hours))return res.status(400).json({error:'El alquiler mínimo es de '+settings.minimum_hours+' horas.'});
  const [created]=await sql`insert into rental_orders(organization_id,rental_business_id,customer_name,phone,address,city,hours,amount,delivery_fee,start_at,notes,created_by)
   values(${business.organization_id},${businessId},${order.customer_name},${order.phone},${order.address},${order.city},${order.hours},${order.amount},${settings.delivery_fee},${order.start_at},${order.notes},${user.id}) returning *`;
  await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,to_status,details)
   values(${business.organization_id},${businessId},${created.id},${user.id},'created',${created.status},${sql.json({hours:order.hours,amount:order.amount})})`;
  return res.status(201).json({order:created});
 }
 const body=req.body||{},id=cleanText(body.id,64),action=cleanText(body.action,40);
 if(!/^[0-9a-f-]{36}$/i.test(id))return res.status(400).json({error:'Orden no válida.'});
 const [current]=await sql`select * from rental_orders where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId}`;
 if(!current)return res.status(404).json({error:'Alquiler no encontrado en esta empresa.'});
 if(!canManage){
  const delivery=['dispatch','arrive','deliver'].includes(action)&&current.delivery_worker_id===user.id;
  const pickup=['dispatch_pickup','arrive_pickup','collect'].includes(action)&&current.pickup_worker_id===user.id;
  if(!delivery&&!pickup)return res.status(403).json({error:'Solo puedes actualizar las entregas o recogidas que te asignaron en esta empresa.'});
 }
 if(action==='assign_machine'){
  if(!canManage)return res.status(403).json({error:'Acción exclusiva del administrador.'});
  const machineId=cleanText(body.machine_id,64);
  const updated=await sql.begin(async tx=>{
   const [machine]=await tx`select * from rental_machines where id=${machineId} and organization_id=${business.organization_id} and rental_business_id=${businessId} and status='available' for update`;
   if(!machine)throw Object.assign(new Error('La lavadora no existe o no está disponible en esta empresa.'),{status:409});
   const [order]=await tx`update rental_orders set machine_id=${machine.id},status='washer_assigned',updated_at=now()
    where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} and status in ('received','confirmed') returning *`;
   if(!order)throw Object.assign(new Error('La orden cambió de estado. Actualiza e inténtalo de nuevo.'),{status:409});
   await tx`update rental_machines set status='assigned',updated_at=now() where id=${machine.id} and rental_business_id=${businessId}`;
   await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${id},${user.id},'machine_assigned',${current.status},'washer_assigned',${tx.json({machine_id:machine.id,asset_code:machine.asset_code})})`;
   return order;
  });
  return res.status(200).json({order:updated});
 }
 if(action==='assign_worker'||action==='assign_pickup_worker'){
  if(!canManage)return res.status(403).json({error:'Acción exclusiva del administrador.'});
  const workerId=cleanText(body.worker_id,64),pickup=action==='assign_pickup_worker';
  const [worker]=await sql`select u.id from users u join rental_business_members bm on bm.user_id=u.id
   where u.id=${workerId} and u.active=true
    and bm.rental_business_id=${businessId} and bm.active=true and bm.role in ('worker','admin')`;
  if(!worker)return res.status(400).json({error:'El trabajador debe estar vinculado a esta empresa antes de recibir pedidos.'});
  const next=pickup?'pickup_worker_assigned':current.status;
  const [updated]=pickup
   ?await sql`update rental_orders set pickup_worker_id=${workerId},status=${next},updated_at=now() where id=${id} and rental_business_id=${businessId} returning *`
   :await sql`update rental_orders set delivery_worker_id=${workerId},updated_at=now() where id=${id} and rental_business_id=${businessId} returning *`;
  await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
   values(${business.organization_id},${businessId},${id},${user.id},${action},${current.status},${next},${sql.json({worker_id:workerId})})`;
  return res.status(200).json({order:updated});
 }
 if(action==='mark_paid'){
  if(!canManage)return res.status(403).json({error:'Solo el administrador puede confirmar pagos.'});
  const [updated]=await sql`update rental_orders set payment_status='paid',updated_at=now() where id=${id} and rental_business_id=${businessId} returning *`;
  await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status)
   values(${business.organization_id},${businessId},${id},${user.id},'payment_received',${current.status},${current.status})`;
  return res.status(200).json({order:updated});
 }
 if(action==='machine_status'){
  if(!canManage)return res.status(403).json({error:'Acción exclusiva del administrador.'});
  if(!['available','maintenance','inactive'].includes(body.status))return res.status(400).json({error:'Estado de lavadora no permitido.'});
  return res.status(400).json({error:'Actualiza el estado desde el inventario de lavadoras.'});
 }
 if(['dispatch','arrive','deliver'].includes(action)&&!current.delivery_worker_id)return res.status(409).json({error:'Asigna un trabajador de entrega antes de avanzar.'});
 if(['dispatch','arrive','deliver'].includes(action)&&!current.machine_id)return res.status(409).json({error:'Asigna una lavadora antes de programar la entrega.'});
 if(['dispatch_pickup','arrive_pickup','collect'].includes(action)&&!current.pickup_worker_id)return res.status(409).json({error:'Asigna un trabajador para la recogida.'});
 let next;try{next=nextRentalStatus(current.status,action)}catch(e){return res.status(409).json({error:e.message})}
 const pickupAt=action==='schedule_pickup'?new Date(body.pickup_at):null;
 if(action==='schedule_pickup'&&(!canManage||!body.pickup_at||Number.isNaN(pickupAt.getTime())||pickupAt.getTime()<=Date.now()))return res.status(400).json({error:'Selecciona una fecha futura para la recogida.'});
 const [updated]=await sql`update rental_orders set status=${next},delivered_at=case when ${next}='delivered' then now() else delivered_at end,
  pickup_at=case when ${next}='pickup_scheduled' then ${pickupAt} else pickup_at end,
  collected_at=case when ${next}='collected' then now() else collected_at end,updated_at=now()
  where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} returning *`;
 if(next==='delivered'&&current.machine_id)await sql`update rental_machines set status='rented',updated_at=now() where id=${current.machine_id} and rental_business_id=${businessId} and status='assigned'`;
 if(next==='available'&&current.machine_id)await sql`update rental_machines set status='available',cumulative_rental_hours=cumulative_rental_hours+${current.hours},updated_at=now() where id=${current.machine_id} and rental_business_id=${businessId}`;
 if(next==='cancelled'&&current.machine_id)await sql`update rental_machines set status='available',updated_at=now() where id=${current.machine_id} and rental_business_id=${businessId} and status='assigned'`;
 await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status)
  values(${business.organization_id},${businessId},${id},${user.id},${action},${current.status},${next})`;
 return res.status(200).json({order:updated});
});
`;
    const used=new Set(rows.map(r=>Number(r.asset_code.slice(4))).filter(Number.isFinite));
    let next=1;while(used.has(next))next++;
    const codes=[];while(codes.length<count){if(!used.has(next)){codes.push('LAV-'+String(next).padStart(3,'0'));used.add(next)}next++}
    const inserted=await tx`insert into rental_machines(organization_id,rental_business_id,asset_code)
     select ${business.organization_id},${businessId},code from unnest(${codes}::text[]) as code returning id,asset_code,status`;
    return inserted;
   });
   return res.status(201).json({created:created.length,machines:created});
  }
  let order;try{order=validateRentalOrder(body)}catch(e){return res.status(400).json({error:e.message})}
  const [settings]=await sql`select * from rental_settings where organization_id=${business.organization_id} and rental_business_id=${businessId}`;
  if(!settings)return res.status(409).json({error:'La empresa aún no tiene configuradas sus tarifas.'});
  if(order.hours<Number(settings.minimum_hours))return res.status(400).json({error:'El alquiler mínimo es de '+settings.minimum_hours+' horas.'});
  const [created]=await sql`insert into rental_orders(organization_id,rental_business_id,customer_name,phone,address,city,hours,amount,delivery_fee,start_at,notes,created_by)
   values(${business.organization_id},${businessId},${order.customer_name},${order.phone},${order.address},${order.city},${order.hours},${order.amount},${settings.delivery_fee},${order.start_at},${order.notes},${user.id}) returning *`;
  await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,to_status,details)
   values(${business.organization_id},${businessId},${created.id},${user.id},'created',${created.status},${sql.json({hours:order.hours,amount:order.amount})})`;
  return res.status(201).json({order:created});
 }
 const body=req.body||{},id=cleanText(body.id,64),action=cleanText(body.action,40);
 if(!/^[0-9a-f-]{36}$/i.test(id))return res.status(400).json({error:'Orden no válida.'});
 const [current]=await sql`select * from rental_orders where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId}`;
 if(!current)return res.status(404).json({error:'Alquiler no encontrado en esta empresa.'});
 if(!canManage){
  const delivery=['dispatch','arrive','deliver'].includes(action)&&current.delivery_worker_id===user.id;
  const pickup=['dispatch_pickup','arrive_pickup','collect'].includes(action)&&current.pickup_worker_id===user.id;
  if(!delivery&&!pickup)return res.status(403).json({error:'Solo puedes actualizar las entregas o recogidas que te asignaron en esta empresa.'});
 }
 if(action==='assign_machine'){
  if(!canManage)return res.status(403).json({error:'Acción exclusiva del administrador.'});
  const machineId=cleanText(body.machine_id,64);
  const updated=await sql.begin(async tx=>{
   const [machine]=await tx`select * from rental_machines where id=${machineId} and organization_id=${business.organization_id} and rental_business_id=${businessId} and status='available' for update`;
   if(!machine)throw Object.assign(new Error('La lavadora no existe o no está disponible en esta empresa.'),{status:409});
   const [order]=await tx`update rental_orders set machine_id=${machine.id},status='washer_assigned',updated_at=now()
    where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} and status in ('received','confirmed') returning *`;
   if(!order)throw Object.assign(new Error('La orden cambió de estado. Actualiza e inténtalo de nuevo.'),{status:409});
   await tx`update rental_machines set status='assigned',updated_at=now() where id=${machine.id} and rental_business_id=${businessId}`;
   await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${id},${user.id},'machine_assigned',${current.status},'washer_assigned',${tx.json({machine_id:machine.id,asset_code:machine.asset_code})})`;
   return order;
  });
  return res.status(200).json({order:updated});
 }
 if(action==='assign_worker'||action==='assign_pickup_worker'){
  if(!canManage)return res.status(403).json({error:'Acción exclusiva del administrador.'});
  const workerId=cleanText(body.worker_id,64),pickup=action==='assign_pickup_worker';
  const [worker]=await sql`select u.id from users u join rental_business_members bm on bm.user_id=u.id
   where u.id=${workerId} and u.active=true
    and bm.rental_business_id=${businessId} and bm.active=true and bm.role in ('worker','admin')`;
  if(!worker)return res.status(400).json({error:'El trabajador debe estar vinculado a esta empresa antes de recibir pedidos.'});
  const next=pickup?'pickup_worker_assigned':current.status;
  const [updated]=pickup
   ?await sql`update rental_orders set pickup_worker_id=${workerId},status=${next},updated_at=now() where id=${id} and rental_business_id=${businessId} returning *`
   :await sql`update rental_orders set delivery_worker_id=${workerId},updated_at=now() where id=${id} and rental_business_id=${businessId} returning *`;
  await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
   values(${business.organization_id},${businessId},${id},${user.id},${action},${current.status},${next},${sql.json({worker_id:workerId})})`;
  return res.status(200).json({order:updated});
 }
 if(action==='mark_paid'){
  if(!canManage)return res.status(403).json({error:'Solo el administrador puede confirmar pagos.'});
  const [updated]=await sql`update rental_orders set payment_status='paid',updated_at=now() where id=${id} and rental_business_id=${businessId} returning *`;
  await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status)
   values(${business.organization_id},${businessId},${id},${user.id},'payment_received',${current.status},${current.status})`;
  return res.status(200).json({order:updated});
 }
 if(action==='machine_status'){
  if(!canManage)return res.status(403).json({error:'Acción exclusiva del administrador.'});
  if(!['available','maintenance','inactive'].includes(body.status))return res.status(400).json({error:'Estado de lavadora no permitido.'});
  return res.status(400).json({error:'Actualiza el estado desde el inventario de lavadoras.'});
 }
 if(['dispatch','arrive','deliver'].includes(action)&&!current.delivery_worker_id)return res.status(409).json({error:'Asigna un trabajador de entrega antes de avanzar.'});
 if(['dispatch','arrive','deliver'].includes(action)&&!current.machine_id)return res.status(409).json({error:'Asigna una lavadora antes de programar la entrega.'});
 if(['dispatch_pickup','arrive_pickup','collect'].includes(action)&&!current.pickup_worker_id)return res.status(409).json({error:'Asigna un trabajador para la recogida.'});
 let next;try{next=nextRentalStatus(current.status,action)}catch(e){return res.status(409).json({error:e.message})}
 const pickupAt=action==='schedule_pickup'?new Date(body.pickup_at):null;
 if(action==='schedule_pickup'&&(!canManage||!body.pickup_at||Number.isNaN(pickupAt.getTime())||pickupAt.getTime()<=Date.now()))return res.status(400).json({error:'Selecciona una fecha futura para la recogida.'});
 const [updated]=await sql`update rental_orders set status=${next},delivered_at=case when ${next}='delivered' then now() else delivered_at end,
  pickup_at=case when ${next}='pickup_scheduled' then ${pickupAt} else pickup_at end,
  collected_at=case when ${next}='collected' then now() else collected_at end,updated_at=now()
  where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} returning *`;
 if(next==='delivered'&&current.machine_id)await sql`update rental_machines set status='rented',updated_at=now() where id=${current.machine_id} and rental_business_id=${businessId} and status='assigned'`;
 if(next==='available'&&current.machine_id)await sql`update rental_machines set status='available',cumulative_rental_hours=cumulative_rental_hours+${current.hours},updated_at=now() where id=${current.machine_id} and rental_business_id=${businessId}`;
 if(next==='cancelled'&&current.machine_id)await sql`update rental_machines set status='available',updated_at=now() where id=${current.machine_id} and rental_business_id=${businessId} and status='assigned'`;
 await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status)
  values(${business.organization_id},${businessId},${id},${user.id},${action},${current.status},${next})`;
 return res.status(200).json({order:updated});
});
