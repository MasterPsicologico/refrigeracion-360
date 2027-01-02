import {db} from '../_lib/db.js';
import {ensureSchema} from '../_lib/schema.js';
import {ensureRentalSchema} from '../_lib/rental-schema.js';
import {handler,requireUser,only} from '../_lib/auth.js';
import {rentalBusinessAccess} from '../_lib/rental-access.js';
import {validateRentalOrder,cleanText,nextRentalStatus,canChangeRentalPricing} from '../_lib/rental-domain.js';
import {dispatchRentalNotificationOutbox} from '../_lib/rental-notification-service.js';
import {dispatchPendingRentalAssignments,expireStaleRentalAssignments} from '../_lib/rental-assignment-service.js';
import {syncRentalPickupReminders} from '../_lib/rental-jobs.js';
const rentalHandler=handler(async(req,res)=>{
 if(!['GET','POST','PATCH'].includes(req.method)){res.setHeader('Allow','GET, POST, PATCH');return res.status(405).json({error:'Método no permitido.'})}
 if(req.method!=='GET'){await ensureSchema();await ensureRentalSchema();}
 const user=await requireUser(req),sql=db();
 const requestedId=cleanText(req.query?.business_id||req.body?.business_id,64);
 const access=await rentalBusinessAccess(user,requestedId),business=access.business,businessId=business.id,canManage=access.canManage;
 if(req.method==='GET'){
  if(!canManage)return res.status(403).json({error:'Solo la administración puede crear alquileres internos. El trabajador puede gestionar únicamente las tareas que tiene asignadas.'});
  const [settings]=await sql`select * from rental_settings where organization_id=${business.organization_id} and rental_business_id=${businessId}`;
  const publicRequests=canManage?await sql`select p.id,p.customer_name,p.phone,p.address,p.city,p.department,p.latitude,p.longitude,p.status,p.scheduled_delivery_at,p.created_at,p.converted_order_id,r.status as rental_status,r.worker_assignment_status,r.estimated_delivery_at,r.machine_id,m.asset_code as machine_code,du.full_name as delivery_worker_name from rental_public_requests p left join rental_orders r on r.id=p.converted_order_id left join rental_machines m on m.id=r.machine_id left join users du on du.id=r.delivery_worker_id where p.rental_business_id=${businessId} order by p.created_at desc limit 100`:[];
  const orderOffset=Math.max(0,Math.min(1000000,Number.parseInt(req.query?.offset||'0',10)||0));
  const machines=canManage
   ?await sql`select m.*,(select coalesce(json_agg(json_build_object('event_type',e.event_type,'actor_id',e.actor_id,'from_status',e.from_status,'to_status',e.to_status,'details',e.details,'created_at',e.created_at) order by e.created_at desc),'[]'::json) from rental_machine_events e where e.machine_id=m.id and e.rental_business_id=m.rental_business_id) as history from rental_machines m where m.organization_id=${business.organization_id} and m.rental_business_id=${businessId} and m.archived_at is null order by m.asset_code`
   :await sql`select * from rental_machines where organization_id=${business.organization_id} and rental_business_id=${businessId} and archived_at is null and id in (select machine_id from rental_orders where rental_business_id=${businessId} and (delivery_worker_id=${user.id} or pickup_worker_id=${user.id})) order by asset_code`;
  let orders=canManage
   ?await sql`select r.*,m.asset_code as machine_code,du.full_name as delivery_worker_name,pu.full_name as pickup_worker_name,p.latitude as latitude,p.longitude as longitude,
     (select coalesce(json_agg(json_build_object('event_type',e.event_type,'actor_id',e.actor_id,'from_status',e.from_status,'to_status',e.to_status,'details',case when e.actor_id is not null and coalesce(e.details->>'actor_name','')='' then coalesce(e.details,'{}'::jsonb)||jsonb_build_object('actor_name',u.full_name) else e.details end,'created_at',e.created_at) order by e.created_at asc),'[]'::json)
      from rental_order_events e left join users u on u.id=e.actor_id where e.rental_order_id=r.id and e.rental_business_id=r.rental_business_id) as events
     from rental_orders r left join rental_machines m on m.id=r.machine_id
     left join users du on du.id=r.delivery_worker_id left join users pu on pu.id=r.pickup_worker_id left join rental_public_requests p on p.converted_order_id=r.id and p.rental_business_id=r.rental_business_id
     where r.organization_id=${business.organization_id} and r.rental_business_id=${businessId} and r.archived_at is null order by r.created_at desc limit 250 offset ${orderOffset}`
   :await sql`select r.*,m.asset_code as machine_code,du.full_name as delivery_worker_name,pu.full_name as pickup_worker_name,p.latitude as latitude,p.longitude as longitude,
     (select coalesce(json_agg(json_build_object('event_type',e.event_type,'actor_id',e.actor_id,'from_status',e.from_status,'to_status',e.to_status,'details',case when e.actor_id is not null and coalesce(e.details->>'actor_name','')='' then coalesce(e.details,'{}'::jsonb)||jsonb_build_object('actor_name',u.full_name) else e.details end,'created_at',e.created_at) order by e.created_at asc),'[]'::json)
      from rental_order_events e left join users u on u.id=e.actor_id where e.rental_order_id=r.id and e.rental_business_id=r.rental_business_id) as events
     from rental_orders r left join rental_machines m on m.id=r.machine_id
     left join users du on du.id=r.delivery_worker_id left join users pu on pu.id=r.pickup_worker_id left join rental_public_requests p on p.converted_order_id=r.id and p.rental_business_id=r.rental_business_id
     where r.organization_id=${business.organization_id} and r.rental_business_id=${businessId}
      and (r.archived_at is null or ((r.delivery_worker_id=${user.id} or r.pickup_worker_id=${user.id}) and r.status not in ('available','collected','inspected')))
      and (r.delivery_worker_id=${user.id} or r.pickup_worker_id=${user.id}) order by r.created_at desc limit 250 offset ${orderOffset}`;
  const reminderAcks=await sql`select rental_order_id,reminder_type from rental_order_reminder_acknowledgements where rental_business_id=${businessId} and user_id=${user.id}`;
  const ackSet=new Set(reminderAcks.map(x=>x.rental_order_id+':'+x.reminder_type));
  orders=orders.map(order=>({...order,pickup_reminder_15m_acknowledged_by_me:ackSet.has(order.id+':15m'),pickup_reminder_due_acknowledged_by_me:ackSet.has(order.id+':due')}));
  const workers=await sql`select u.id,u.full_name,u.username,m.role as business_role,m.delivery_available
   from rental_business_members m join users u on u.id=m.user_id
   where m.rental_business_id=${businessId} and m.active=true and u.active=true and (${canManage} or u.id=${user.id}) order by u.full_name`;
  return res.status(200).json({business:{id:business.id,name:business.name,created_by:business.created_by,membership_role:access.role,owner_delivery_enabled:Boolean(business.owner_delivery_enabled),service_city:business.service_city,service_department:business.service_department,service_address:business.service_address,service_latitude:business.service_latitude,service_longitude:business.service_longitude,service_area_enabled:business.service_area_enabled},canManage,settings,machines,orders,hasMoreOrders:orders.length===250,workers,publicRequests});
 }
 if(req.method==='POST'){
  if(!canManage)return res.status(403).json({error:'Solo el dueño o administrador puede crear alquileres desde el panel interno. El trabajador puede gestionar únicamente los servicios que le fueron asignados.'});
  const body=req.body||{};
  if(body.action==='public_request_status'){
   if(!canManage)return res.status(403).json({error:'Solo el administrador puede gestionar solicitudes públicas.'});
   const requestId=cleanText(body.request_id,64),status=cleanText(body.status,20);
   if(!['contacted','accepted','declined'].includes(status))return res.status(400).json({error:'Estado de solicitud no válido.'});
   if(status==='accepted'){
    let diagnosticStage='lock_public_request';
    try {
    const result=await sql.begin(async tx=>{
     await tx`set local lock_timeout = '3s'`;
     await tx`set local statement_timeout = '12000ms'`;
     diagnosticStage='lock_public_request';
     const [request]=await tx`select * from rental_public_requests where id=${requestId} and rental_business_id=${businessId} and organization_id=${business.organization_id} for update`;
     if(!request)throw Object.assign(new Error('No se encontró la solicitud en esta empresa.'),{status:404});
     if(request.converted_order_id){
      diagnosticStage='load_existing_order';
      const [existing]=await tx`select r.*,u.full_name as delivery_worker_name,m.asset_code as machine_code from rental_orders r left join users u on u.id=r.delivery_worker_id left join rental_machines m on m.id=r.machine_id where r.id=${request.converted_order_id} and r.rental_business_id=${businessId}`;
      return {request,order:existing,alreadyConverted:true};
     }
     if(!['pending','contacted'].includes(request.status))throw Object.assign(new Error('Esta solicitud ya fue descartada y no puede aceptarse.'),{status:409});
     diagnosticStage='load_rental_settings';
     const [settings]=await tx`select * from rental_settings where organization_id=${business.organization_id} and rental_business_id=${businessId}`;
     if(!settings)throw Object.assign(new Error('La empresa aún no tiene tarifas configuradas. Configura las tarifas antes de aceptar solicitudes.'),{status:409});
     const minimum=Math.max(4,Number(settings.minimum_hours)||4),hours=minimum,amount=Math.round((Number(settings.hourly_rate)||3000)*hours);
     const rawPhone=String(request.phone||'').trim(),digits=rawPhone.replace(/\\D/g,''),phone=rawPhone.startsWith('+')?'+'+digits:(digits.length===10?'+57'+digits:digits.startsWith('57')?'+'+digits:digits);
     diagnosticStage='upsert_customer';
     const [customer]=await tx`insert into rental_customers(organization_id,rental_business_id,full_name,phone,address,city,whatsapp_opt_in,whatsapp_consent_at,first_rental_at,last_rental_at,rental_count)
      values(${business.organization_id},${businessId},${request.customer_name},${phone},${request.address},${request.city},${Boolean(request.whatsapp_opt_in)},case when ${Boolean(request.whatsapp_opt_in)} then now() else null end,now(),now(),1)
      on conflict(rental_business_id,phone) do update set full_name=excluded.full_name,address=excluded.address,city=excluded.city,
       whatsapp_opt_in=rental_customers.whatsapp_opt_in or excluded.whatsapp_opt_in,
       whatsapp_consent_at=case when rental_customers.whatsapp_opt_in or excluded.whatsapp_opt_in then coalesce(rental_customers.whatsapp_consent_at,excluded.whatsapp_consent_at,now()) else null end,
       last_rental_at=now(),rental_count=rental_customers.rental_count+1,updated_at=now() returning id`;
     diagnosticStage='select_available_worker';
     let [worker]=await tx`select u.id,u.full_name from rental_business_members bm join users u on u.id=bm.user_id
      where bm.rental_business_id=${businessId} and bm.organization_id=${business.organization_id} and bm.active=true and bm.role='worker' and bm.delivery_available=true and u.active=true
      and not exists(select 1 from rental_orders busy where busy.rental_business_id=${businessId}
       and (busy.delivery_worker_id=u.id or busy.pickup_worker_id=u.id)
       and busy.status in ('received','confirmed','washer_assigned','preparing','worker_en_route','worker_arrived','pickup_en_route','pickup_arrived'))
      order by (select count(*) from rental_orders assigned where assigned.rental_business_id=${businessId} and assigned.delivery_worker_id=u.id),
       (select max(last_order.created_at) from rental_orders last_order where last_order.rental_business_id=${businessId} and last_order.delivery_worker_id=u.id) asc nulls first,u.full_name
      limit 1 for update of bm skip locked`;
     if(!worker){diagnosticStage='select_owner_fallback';const [ownerWorker]=await tx`select u.id,u.full_name from rental_businesses b join users u on u.id=b.created_by where b.id=${businessId} and b.owner_delivery_enabled=true and u.active=true and not exists(select 1 from rental_orders busy where busy.rental_business_id=${businessId} and (busy.delivery_worker_id=u.id or busy.pickup_worker_id=u.id) and busy.status in ('received','confirmed','washer_assigned','preparing','worker_en_route','worker_arrived','pickup_en_route','pickup_arrived'))`;worker=ownerWorker||null;}
     diagnosticStage='reserve_available_machine';
     const [machine]=await tx`select id,asset_code from rental_machines where organization_id=${business.organization_id} and rental_business_id=${businessId} and status='available' and archived_at is null order by asset_code asc limit 1 for update skip locked`;
     diagnosticStage='calculate_delivery_eta';
     const [history]=await tx`select count(*)::int as samples,percentile_cont(0.5) within group(order by extract(epoch from (delivered_at-created_at))/60)::numeric as median_minutes
      from rental_orders where rental_business_id=${businessId} and lower(trim(city))=lower(trim(${request.city}))
       and delivered_at is not null and delivered_at>=now()-interval '60 days'`;
     const samples=Number(history?.samples||0),median=Number(history?.median_minutes||0);
     const etaMinutes=samples>=5&&Number.isFinite(median)&&median>=5&&median<=240?Math.max(5,Math.round(median/5)*5):null;
     const requestedDeliveryAt=request.scheduled_delivery_at||(etaMinutes===null?null:new Date(Date.now()+etaMinutes*60000).toISOString());
     diagnosticStage='create_rental_order';
     const [order]=await tx`insert into rental_orders(organization_id,rental_business_id,customer_id,order_source,customer_name,phone,address,city,hours,pricing_mode,duration_mode,fixed_hours,amount,delivery_fee,worker_commission_percent,notes,created_by,delivery_worker_id,pickup_worker_id,machine_id,status,worker_assignment_status,worker_assignment_pending_at,estimated_delivery_at)
      values(${business.organization_id},${businessId},${customer.id},'private',${request.customer_name},${phone},${request.address},${request.city},${hours},'fixed','fixed',${hours},${amount},${Number(settings.delivery_fee)||0},${Number(settings.worker_commission_percent??30)},'Solicitud web aceptada · '||${request.id},${user.id},${worker?.id||null},null,${machine?.id||null},${machine?'washer_assigned':'confirmed'},${worker?'assigned':'pending'},case when ${Boolean(worker)} then null else now() end,${requestedDeliveryAt}) returning *`;
     if(machine){
      diagnosticStage='mark_machine_assigned';
      // El pedido acaba de crearse; no hay una lavadora anterior que liberar.
   await tx`update rental_machines set status='assigned',updated_at=now() where id=${machine.id} and rental_business_id=${businessId}`;
      diagnosticStage='write_machine_event';
      await tx`insert into rental_machine_events(organization_id,rental_business_id,machine_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
       values(${business.organization_id},${businessId},${machine.id},${order.id},${user.id},'public_request_reserved','available','assigned',${tx.json({asset_code:machine.asset_code,source_request_id:request.id})})`;
     }
     diagnosticStage='mark_request_accepted';
     await tx`update rental_public_requests set status='accepted',converted_order_id=${order.id},updated_at=now() where id=${request.id}`;
     diagnosticStage='write_confirm_event';
     await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
      values(${business.organization_id},${businessId},${order.id},${user.id},'confirm','received','confirmed',${tx.json({source:'public_request',request_id:request.id,whatsapp_opt_in:Boolean(request.whatsapp_opt_in),worker_id:worker?.id||null,worker_name:worker?.full_name||null,assignment_status:worker?'assigned':'pending',machine_id:machine?.id||null,estimated_delivery_at:order.estimated_delivery_at,estimated_delivery_minutes:etaMinutes,eta_basis:request.scheduled_delivery_at?'customer_selected_schedule':samples>=5?'median_of_recent_completed_deliveries_same_city':null})})`;
     if(worker){
      diagnosticStage='write_worker_assignment_event';
      await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
       values(${business.organization_id},${businessId},${order.id},${user.id},'assign_worker','confirmed',${order.status},${tx.json({worker_id:worker.id,worker_name:worker.full_name,source:'automatic_available_worker'})})`;
     }else{
      diagnosticStage='write_assignment_pending_event';
      await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
       values(${business.organization_id},${businessId},${order.id},${user.id},'worker_assignment_pending','confirmed',${order.status},${tx.json({reason:'all_workers_busy_or_none_available'})})`;
     }
     return {request:{id:request.id,status:'accepted',converted_order_id:order.id},order,worker:worker||null,machine:machine||null,eta_minutes:etaMinutes,assignment_status:worker?'assigned':'pending',alreadyConverted:false};
    });
    return res.json({...result,message:result.alreadyConverted?'Esta solicitud ya estaba convertida en alquiler.':'Solicitud aceptada y convertida en alquiler.'});
    } catch(error) {
     console.error('rental_public_request_accept_failed', {
      request_id:requestId, stage:diagnosticStage, code:error?.code||null,
      message:error?.message||'Unknown database error', detail:error?.detail||null,
      hint:error?.hint||null, where:error?.where||null, position:error?.position||null,
      schema:error?.schema||null, table:error?.table||null, column:error?.column||null,
      routine:error?.routine||null
     });
     throw error;
    }
   }
   const [request]=await sql`update rental_public_requests set status=${status},updated_at=now() where id=${requestId} and rental_business_id=${businessId} and organization_id=${business.organization_id} and converted_order_id is null and status in ('pending','contacted') returning id,status`;
   if(!request)return res.status(409).json({error:'No se encontró una solicitud pendiente o ya fue convertida en alquiler.'});
   return res.json({request,message:'Estado de solicitud actualizado.'});
  }
  if(body.action==='assignment_preview'){
   if(!canManage)return res.status(403).json({error:'Solo el administrador puede crear pedidos desde este panel.'});
   const [available]=await sql`select count(*)::int as total from rental_business_members bm join users u on u.id=bm.user_id
    where bm.rental_business_id=${businessId} and bm.organization_id=${business.organization_id} and bm.active=true and bm.role='worker' and bm.delivery_available=true and u.active=true
`;
   const [ownerBusy]=await sql`select exists(select 1 from rental_orders busy where busy.rental_business_id=${businessId}
    and (busy.delivery_worker_id=${user.id} or busy.pickup_worker_id=${user.id})
    and busy.status in ('received','confirmed','washer_assigned','preparing','worker_en_route','worker_arrived','pickup_en_route','pickup_arrived')) as busy`;
   const canSelfAssign=Boolean(business.created_by===user.id&&business.owner_delivery_enabled&&!ownerBusy?.busy);
   return res.status(200).json({available_workers:Number(available?.total||0),can_self_assign:canSelfAssign,creator_name:user.full_name||'Administrador'});
  }
  if(body.action==='machine'){
   if(!canManage)return res.status(403).json({error:'Solo el administrador puede modificar el inventario.'});
   const code=cleanText(body.asset_code,40).toUpperCase();
   if(!/^[A-Z0-9-]{2,40}$/.test(code))return res.status(400).json({error:'El código de lavadora debe tener entre 2 y 40 caracteres.'});
   const [machine]=await sql`insert into rental_machines(organization_id,rental_business_id,asset_code,brand,model,serial_number,location,notes,next_maintenance_at)
    values(${business.organization_id},${businessId},${code},${cleanText(body.brand,80)},${cleanText(body.model,80)},${cleanText(body.serial_number,100)||null},${cleanText(body.location,160)},${cleanText(body.notes,1000)},${cleanText(body.next_maintenance_at,10)||null}::date) returning *`;
   return res.status(201).json({machine});
  }
  if(body.action==='bulk_machines'){
   if(!canManage)return res.status(403).json({error:'Solo el administrador puede modificar el inventario.'});
   const count=Number(body.count);
   if(!Number.isInteger(count)||count<1||count>500)return res.status(400).json({error:'Indica una cantidad entre 1 y 500 lavadoras.'});
   const created=await sql.begin(async tx=>{
    const [locked]=await tx`select id from rental_businesses where id=${businessId} and organization_id=${business.organization_id} for update`;
    if(!locked)throw Object.assign(new Error('Empresa no encontrada.'),{status:404});
    const rows=await tx`select asset_code from rental_machines where rental_business_id=${businessId} and asset_code ~ '^LAV-[0-9]+$'`;
    const used=new Set(rows.map(r=>Number(String(r.asset_code).slice(4))).filter(n=>Number.isInteger(n)&&n>0));
    let next=1;
    while(used.has(next))next++;
    const codes=[];
    while(codes.length<count){
     if(!used.has(next)){codes.push('LAV-'+String(next).padStart(3,'0'));used.add(next)}
     next++;
    }
    return tx`insert into rental_machines(organization_id,rental_business_id,asset_code)
     select ${business.organization_id},${businessId},code from unnest(${codes}::text[]) as code
     returning id,asset_code,status`;
   });
   return res.status(201).json({created:created.length,machines:created});
  }
  const [settings]=await sql`select * from rental_settings where organization_id=${business.organization_id} and rental_business_id=${businessId}`;
  let order;try{order=validateRentalOrder(body,settings||{})}catch(e){return res.status(400).json({error:e.message})}
  if(body.whatsapp_opt_in===true&&!/^\+[1-9]\d{9,14}$/.test(String(order.phone||'').replace(/[\s()-]/g,'')))return res.status(400).json({error:'Para autorizar WhatsApp, registra el número con código de país, por ejemplo +573001234567.'});
  if(!settings)return res.status(409).json({error:'La empresa aún no tiene configuradas sus tarifas.'});
  if(order.hours<Number(settings.minimum_hours))return res.status(400).json({error:'El alquiler mínimo es de '+settings.minimum_hours+' horas.'});
  const requestedDeliveryAt=body.estimated_delivery_at?new Date(body.estimated_delivery_at):null;
  if(!requestedDeliveryAt||Number.isNaN(requestedDeliveryAt.getTime())||requestedDeliveryAt.getTime()<=Date.now())return res.status(400).json({error:'Selecciona una fecha y hora futura para la entrega.'});
  const created=await sql.begin(async tx=>{
   const phone=order.phone.replace(/[^0-9+]/g,'');
   let customerId=null;
   if(phone){
    const [customer]=await tx`insert into rental_customers(organization_id,rental_business_id,full_name,phone,address,city,first_rental_at,last_rental_at,rental_count)
     values(${business.organization_id},${businessId},${order.customer_name},${phone},${order.address},${order.city},now(),now(),1)
     on conflict(rental_business_id,phone) do update set full_name=case when excluded.full_name='Cliente pendiente' then rental_customers.full_name else excluded.full_name end,
      address=case when excluded.address='' then rental_customers.address else excluded.address end,
      city=case when excluded.city='' then rental_customers.city else excluded.city end,
      whatsapp_opt_in=rental_customers.whatsapp_opt_in or ${Boolean(body.whatsapp_opt_in)},
      whatsapp_consent_at=case when rental_customers.whatsapp_opt_in or ${Boolean(body.whatsapp_opt_in)} then coalesce(rental_customers.whatsapp_consent_at,now()) else null end,
      first_rental_at=coalesce(rental_customers.first_rental_at,now()),last_rental_at=now(),rental_count=rental_customers.rental_count+1,updated_at=now()
     returning id`;
    customerId=customer.id;
   }else{
    const [customer]=await tx`insert into rental_customers(organization_id,rental_business_id,full_name,phone,address,city,first_rental_at,last_rental_at,rental_count)
     values(${business.organization_id},${businessId},${order.customer_name},null,${order.address},${order.city},now(),now(),1) returning id`;
    customerId=customer.id;
   }
   let assignedWorker=null,assignmentSource='pending_queue';
   if(body.self_accept===true){
    if(!canManage||business.created_by!==user.id||!business.owner_delivery_enabled)throw Object.assign(new Error('No tienes habilitada la opción para asumir entregas de esta empresa.'),{status:403});
    assignedWorker={id:user.id,full_name:user.full_name||'Administrador'};
    assignmentSource='owner_self_accept';
   }
   const [machine]=await tx`select id,asset_code from rental_machines where organization_id=${business.organization_id} and rental_business_id=${businessId} and status='available' and archived_at is null order by asset_code asc limit 1 for update skip locked`;
   if(!machine)throw Object.assign(new Error('No hay lavadoras disponibles en el inventario de esta empresa. Registra o libera una lavadora antes de crear el alquiler.'),{status:409});
   const [createdOrder]=await tx`insert into rental_orders(organization_id,rental_business_id,customer_id,order_source,customer_name,phone,address,city,hours,pricing_mode,duration_mode,fixed_hours,amount,delivery_fee,worker_commission_percent,start_at,estimated_delivery_at,notes,created_by,delivery_worker_id,pickup_worker_id,machine_id,status,worker_assignment_status,worker_assignment_pending_at)
    values(${business.organization_id},${businessId},${customerId},'private',${order.customer_name},${phone},${order.address},${order.city},${order.hours},${order.duration_mode==='open_ended'?'open_ended':order.duration_mode==='half_day'?'half_day':order.duration_mode==='full_day'?'full_day':'fixed'},${order.duration_mode==='open_ended'?'open_ended':'fixed'},${order.duration_mode==='open_ended'?null:order.hours},${order.amount},${settings.delivery_fee},${Number(settings.worker_commission_percent??30)},null,${requestedDeliveryAt.toISOString()},${order.notes},${user.id},${assignedWorker?.id||null},null,${machine.id},${assignedWorker?'washer_assigned':'received'},${assignedWorker?'assigned':'pending'},case when ${Boolean(assignedWorker)} then null else now() end) returning *`;
   await tx`update rental_machines set status='assigned',updated_at=now() where id=${machine.id} and rental_business_id=${businessId}`;
   await tx`insert into rental_machine_events(organization_id,rental_business_id,machine_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${machine.id},${createdOrder.id},${user.id},'auto_reserved','available','assigned',${tx.json({asset_code:machine.asset_code,worker_id:assignedWorker?.id||null})})`;
   await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${createdOrder.id},${user.id},'rental_order_created',null,${createdOrder.status},${tx.json({worker_id:assignedWorker?.id||null,machine_id:machine.id,asset_code:machine.asset_code,rule:assignmentSource,worker_name:assignedWorker?.full_name||null,requested_delivery_at:createdOrder.estimated_delivery_at,source:'internal_form'})})`;
   await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details) values(${business.organization_id},${businessId},${createdOrder.id},${user.id},${assignedWorker?'assign_worker':'worker_assignment_pending'},null,${createdOrder.status},${tx.json({worker_id:assignedWorker?.id||null,machine_id:machine.id,asset_code:machine.asset_code,rule:assignmentSource,worker_name:assignedWorker?.full_name||null})})`;
   return createdOrder;
  });
  const dispatchResult=await dispatchPendingRentalAssignments(sql,{businessId,limit:100});
  const [finalOrder]=await sql`select r.*,u.full_name as delivery_worker_name,m.asset_code as machine_code from rental_orders r left join users u on u.id=r.delivery_worker_id left join rental_machines m on m.id=r.machine_id where r.id=${created.id} and r.rental_business_id=${businessId}`;
  const worker=finalOrder?.delivery_worker_id?{id:finalOrder.delivery_worker_id,full_name:finalOrder.delivery_worker_name||'Trabajador asignado'}:null;
  return res.status(201).json({order:finalOrder||created,worker,assignment_status:worker?'assigned':'pending',assignment_diagnostics:{enabled_workers:dispatchResult.enabledWorkers,free_workers:dispatchResult.freeWorkers,queued_orders:dispatchResult.pending},message:worker?'Alquiler asignado automáticamente.':dispatchResult.freeWorkers>0?'ALERTA: el sistema detectó '+dispatchResult.freeWorkers+' trabajadoras libres, pero no logró guardar la asignación. El pedido quedó protegido en la cola para revisión.':'Alquiler en cola: '+dispatchResult.enabledWorkers+' trabajadoras habilitadas, pero ninguna está libre porque tiene una operación activa.'});
 }
 const body=req.body||{},id=cleanText(body.id,64),action=cleanText(body.action,40);
 if(!/^[0-9a-f-]{36}$/i.test(id))return res.status(400).json({error:'Orden no válida.'});
 let [current]=await sql`select * from rental_orders where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId}`;
 if(!current)return res.status(404).json({error:'Alquiler no encontrado en esta empresa.'});
 if(action==='delete_order'){
  if(!canManage)return res.status(403).json({error:'Solo la administración puede eliminar tarjetas de servicios.'});
  const result=await sql.begin(async tx=>{
   const [locked]=await tx`select * from rental_orders where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} and archived_at is null for update`;
   if(!locked)return {missing:true};
   const reversed=locked.payment_status==='paid',totalAmount=Number(locked.amount||0)+Number(locked.delivery_fee||0);
   const requiresRecovery=['worker_en_route','worker_arrived','delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived'].includes(locked.status);
   const [archived]=await tx`update rental_orders set status='cancelled',archived_at=now(),payment_status=case when payment_status='paid' then 'refunded' else payment_status end,worker_assignment_status='cancelled',worker_assignment_pending_at=null,updated_at=now() where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} and archived_at is null returning id`;
   if(!archived)return {missing:true};
   if(locked.machine_id){
    const [machine]=await tx`select status from rental_machines where id=${locked.machine_id} and rental_business_id=${businessId} for update`;
    if(machine&&['assigned','rented'].includes(machine.status)){
     const nextStatus=requiresRecovery?'maintenance':'available';
     await tx`update rental_machines set status=${nextStatus},updated_at=now() where id=${locked.machine_id} and rental_business_id=${businessId} and status=${machine.status}`;
     await tx`insert into rental_machine_events(organization_id,rental_business_id,machine_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
      values(${business.organization_id},${businessId},${locked.machine_id},${id},${user.id},'order_card_deleted',${machine.status},${nextStatus},${tx.json({requires_physical_recovery:requiresRecovery})})`;
    }
   }
   if(reversed)await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${id},${user.id},'payment_reversed',${locked.status},'cancelled',${tx.json({reason:'Tarjeta eliminada por administración; recaudo retirado de contabilidad',customer_name:locked.customer_name,amount:totalAmount,payment_method:locked.payment_method,original_paid_at:locked.paid_at})})`;
   await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${id},${user.id},'order_card_archived',${locked.status},'cancelled',${tx.json({administrator_name:user.full_name||user.username||'Administrador',customer_name:locked.customer_name,customer_phone:locked.phone,amount:Number(locked.amount||0),delivery_fee:Number(locked.delivery_fee||0),total_amount:totalAmount,payment_reversed:reversed,requires_physical_recovery:requiresRecovery,reason:'Tarjeta eliminada por administración; expediente archivado y excluido de operaciones y contabilidad.'})})`;
   return {archived:true,paymentReversed:reversed,reversedAmount:reversed?totalAmount:0};
  });
  if(result.missing)return res.status(404).json({error:'La tarjeta ya fue retirada o no existe. Actualiza la lista.'});
  return res.json({ok:true,archived:true,id,worker_task_preserved:false,payment_reversed:result.paymentReversed,reversed_amount:result.reversedAmount,message:result.paymentReversed?'Pedido eliminado de operaciones y cuentas; el recaudo confirmado fue revertido. La auditoría conserva cliente, importe y administrador.':'Pedido eliminado de operaciones y cuentas. La auditoría conserva cliente, importe y administrador.'});
 }
 if(action==='adjust_financials'){
  if(!canManage)return res.status(403).json({error:'Solo el dueño o administrador de esta empresa puede corregir importes y fechas.'});
  const amount=Number(body.amount),deliveryFee=Number(body.delivery_fee??current.delivery_fee??0),rawDate=cleanText(body.service_date,40),serviceDate=new Date(rawDate);
  if(!Number.isFinite(amount)||amount<1||amount>100000000)return res.status(400).json({error:'El precio del servicio debe ser mayor que cero y no superar el límite permitido.'});
  if(!Number.isFinite(deliveryFee)||deliveryFee<0||deliveryFee>100000000)return res.status(400).json({error:'El domicilio debe ser un valor igual o superior a cero.'});
  if(!rawDate||Number.isNaN(serviceDate.getTime()))return res.status(400).json({error:'Indica una fecha y hora real del servicio válida.'});
  const result=await sql.begin(async tx=>{
   const [locked]=await tx`select * from rental_orders where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} for update`;
   if(!locked||locked.archived_at)throw Object.assign(new Error('La tarjeta ya fue retirada o no existe.'),{status:404});
   const oldServiceDate=locked.delivered_at||locked.created_at;
   const dateChanged=new Date(oldServiceDate).getTime()!==serviceDate.getTime();
   const [order]=locked.delivered_at
    ?await tx`update rental_orders set amount=${amount},delivery_fee=${deliveryFee},delivered_at=${serviceDate.toISOString()},pickup_at=case when pickup_at is not null then pickup_at+(${serviceDate.toISOString()}::timestamptz-delivered_at) else null end,updated_at=now() where id=${id} and rental_business_id=${businessId} returning *`
    :await tx`update rental_orders set amount=${amount},delivery_fee=${deliveryFee},created_at=${serviceDate.toISOString()},updated_at=now() where id=${id} and rental_business_id=${businessId} returning *`;
   if(!order)throw Object.assign(new Error('No se pudo guardar la corrección. Actualiza el expediente e inténtalo de nuevo.'),{status:409});
   await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${id},${user.id},'owner_financial_correction',${locked.status},${locked.status},${tx.json({old_amount:Number(locked.amount),new_amount:Number(order.amount),old_delivery_fee:Number(locked.delivery_fee||0),new_delivery_fee:Number(order.delivery_fee||0),old_total:Number(locked.amount)+Number(locked.delivery_fee||0),new_total:Number(order.amount)+Number(order.delivery_fee||0),payment_status:locked.payment_status,old_service_date:oldServiceDate,new_service_date:serviceDate.toISOString(),date_changed:dateChanged,corrected_by:user.id})})`;
   return order;
  });
  return res.status(200).json({order:result,message:'Precio y fecha real del servicio corregidos. El recaudo confirmado ahora refleja el importe actualizado y el historial conserva los valores anteriores.'});
 }
 if(action==='confirm'||action==='cancel'){
  if(!canManage)return res.status(403).json({error:'Solo la administración puede confirmar o cancelar este pedido.'});
  const result=await sql.begin(async tx=>{
   const [locked]=await tx`select * from rental_orders where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} and archived_at is null for update`;
   if(!locked)throw Object.assign(new Error('El pedido ya no está disponible o fue cancelado.'),{status:404});
   if(action==='confirm'){
    if(locked.status!=='received')throw Object.assign(new Error('Este pedido ya fue confirmado o cambió de estado. Actualiza la pantalla.'),{status:409});
    const [order]=await tx`update rental_orders set status='confirmed',updated_at=now() where id=${id} and status='received' returning *`;
    if(!order)throw Object.assign(new Error('No se pudo confirmar el pedido porque cambió al mismo tiempo.'),{status:409});
    await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
     values(${business.organization_id},${businessId},${id},${user.id},'confirm','received','confirmed',${tx.json({source:'administrator_confirmation'})})`;
    return {order,confirmed:true};
   }
   const cancellableStatuses=['received','confirmed','washer_assigned','preparing','worker_en_route','worker_arrived','delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived','collected','inspected','available'];
   if(!cancellableStatuses.includes(locked.status))throw Object.assign(new Error('Este pedido ya está cancelado o cambió de estado. Actualiza la pantalla.'),{status:409});
   const requiresRecovery=['worker_en_route','worker_arrived','delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived'].includes(locked.status);
   const reversed=locked.payment_status==='paid';
   const totalAmount=Number(locked.amount||0)+Number(locked.delivery_fee||0);
   const [order]=await tx`update rental_orders set status='cancelled',archived_at=now(),payment_status=case when payment_status='paid' then 'refunded' else payment_status end,worker_assignment_status='cancelled',worker_assignment_pending_at=null,updated_at=now() where id=${id} and status=${locked.status} and archived_at is null returning *`;
   if(!order)throw Object.assign(new Error('No se pudo cancelar el pedido porque cambió al mismo tiempo. Actualiza la pantalla e inténtalo de nuevo.'),{status:409});
   if(locked.machine_id){
    const [machine]=await tx`select status from rental_machines where id=${locked.machine_id} and rental_business_id=${businessId} for update`;
    if(machine&&['assigned','rented'].includes(machine.status)){
     const nextMachineStatus=requiresRecovery?'maintenance':'available';
     await tx`update rental_machines set status=${nextMachineStatus},updated_at=now() where id=${locked.machine_id} and rental_business_id=${businessId} and status=${machine.status}`;
     await tx`insert into rental_machine_events(organization_id,rental_business_id,machine_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
      values(${business.organization_id},${businessId},${locked.machine_id},${id},${user.id},'order_cancelled',${machine.status},${nextMachineStatus},${tx.json({reason:'Pedido cancelado por administración',requires_physical_recovery:requiresRecovery,inventory_note:requiresRecovery?'Lavadora pendiente de recuperación física; revisar antes de volver a marcarla disponible.':'Reserva liberada por cancelación administrativa.'})})`;
    }
   }
   if(reversed)await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${id},${user.id},'payment_reversed',${locked.status},'cancelled',${tx.json({reason:'Pedido cancelado por administración; recaudo excluido de ingresos y cuentas',customer_name:locked.customer_name,amount:totalAmount,payment_method:locked.payment_method,original_paid_at:locked.paid_at})})`;
   await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${id},${user.id},'administrator_order_cancelled',${locked.status},'cancelled',${tx.json({source:'administrator_cancellation',administrator_name:user.full_name||user.username||'Administrador',customer_name:locked.customer_name,customer_phone:locked.phone,amount:Number(locked.amount||0),delivery_fee:Number(locked.delivery_fee||0),total_amount:totalAmount,previous_payment_status:locked.payment_status,payment_reversed:reversed,requires_physical_recovery:requiresRecovery,reason:'Cancelación administrativa solicitada por el responsable de la empresa.'})})`;
   return {order,cancelled:true,requiresRecovery,paymentReversed:reversed,reversedAmount:reversed?totalAmount:0};
  });
  return res.status(200).json({order:result.order,confirmed:Boolean(result.confirmed),cancelled:Boolean(result.cancelled),payment_reversed:Boolean(result.paymentReversed),reversed_amount:result.reversedAmount||0,message:result.confirmed?'Pedido confirmado. Continúa con la asignación y preparación de la lavadora.':result.requiresRecovery?'Pedido cancelado y retirado de las cuentas. El pago confirmado fue revertido y la lavadora quedó pendiente de recuperación física antes de volver a estar disponible.':'Pedido cancelado y retirado de las operaciones y cuentas. El historial conserva quién lo canceló, el cliente y el importe; la lavadora reservada quedó disponible.'});
 }
 // Legacy rentals may lack pickup_worker_id even though the delivery worker owns the follow-up.
 // Let only that same worker claim the unassigned pickup, atomically, before advancing it.
 if(!canManage&&['dispatch_pickup','arrive_pickup','collect'].includes(action)&&!current.pickup_worker_id&&current.delivery_worker_id===user.id&&['delivered','pickup_scheduled'].includes(current.status)){
  const [claimed]=await sql`update rental_orders set pickup_worker_id=${user.id},updated_at=now() where id=${id} and rental_business_id=${businessId} and pickup_worker_id is null and delivery_worker_id=${user.id} returning *`;
  if(claimed){
   current=claimed;
   await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${id},${user.id},'pickup_self_assigned',${current.status},${current.status},${sql.json({worker_id:user.id,source:'original_delivery_worker'})})`;
  }
 }
 if(action==='claim_delivery'){
  if(!canManage)return res.status(403).json({error:'Solo un administrador puede tomar una entrega directamente.'});
  if(!['received','confirmed','washer_assigned','preparing'].includes(current.status))return res.status(409).json({error:'La entrega ya comenzó o el alquiler no admite tomarla.'});
  const [order]=await sql`update rental_orders set delivery_worker_id=${user.id},worker_assignment_status='assigned',worker_assignment_pending_at=null,status=case when status='received' then 'confirmed' else status end,updated_at=now() where id=${id} and rental_business_id=${businessId} returning *`;
  await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details) values(${business.organization_id},${businessId},${id},${user.id},'delivery_taken_by_admin',${current.status},${order.status},${sql.json({worker_id:user.id})})`;
  return res.status(200).json({order});
 }
 if(action==='claim_pickup'){
  if(!canManage)return res.status(403).json({error:'Solo un administrador puede tomar una recogida directamente.'});
  if(!['delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived'].includes(current.status))return res.status(409).json({error:'La recogida ya comenzó o el alquiler no admite tomarla.'});
  const [order]=await sql`update rental_orders set pickup_worker_id=${user.id},status='pickup_worker_assigned',updated_at=now() where id=${id} and rental_business_id=${businessId} returning *`;
  await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details) values(${business.organization_id},${businessId},${id},${user.id},'assign_pickup_worker',${current.status},'pickup_worker_assigned',${sql.json({worker_id:user.id,taken_by_owner:true})})`;
  return res.status(200).json({order});
 }
 if(action==='reschedule_pickup'){
  if(!canManage)return res.status(403).json({error:'Solo un administrador puede modificar la hora de recogida.'});
  const at=new Date(body.pickup_at);
  if(!body.pickup_at||Number.isNaN(at.getTime())||!['delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived'].includes(current.status))return res.status(400).json({error:'Indica una fecha y hora válida para la recogida.'});
  const [order]=await sql`update rental_orders set pickup_at=${at.toISOString()},updated_at=now() where id=${id} and rental_business_id=${businessId} returning *`;
  await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details) values(${business.organization_id},${businessId},${id},${user.id},'reschedule_pickup',${current.status},${current.status},${sql.json({pickup_at:order.pickup_at})})`;
  return res.status(200).json({order});
 }
 if(action==='adjust_delivered_at'){
  if(!canManage)return res.status(403).json({error:'Solo un administrador puede corregir la hora real de entrega.'});
  const at=new Date(body.delivered_at);
  if(!body.delivered_at||Number.isNaN(at.getTime())||!current.delivered_at||!['delivered','pickup_scheduled','pickup_worker_assigned'].includes(current.status))return res.status(400).json({error:'Indica una hora de entrega válida.'});
  const [order]=await sql`update rental_orders set delivered_at=${at.toISOString()},pickup_at=${at.toISOString()}+(${current.hours}::text||' hours')::interval,updated_at=now() where id=${id} and rental_business_id=${businessId} returning *`;
  await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details) values(${business.organization_id},${businessId},${id},${user.id},'delivery_time_adjusted',${current.status},${current.status},${sql.json({delivered_at:order.delivered_at,pickup_at:order.pickup_at})})`;
  return res.status(200).json({order,message:'Hora de entrega corregida y recogida recalculada.'});
 }
 if(!canManage&&['dispatch','arrive','deliver'].includes(action)&&current.delivery_worker_id!==user.id)return res.status(403).json({error:'Solo la persona asignada a esta entrega puede registrar la salida, llegada y entrega.'});
 if(!canManage&&['dispatch_pickup','arrive_pickup','collect'].includes(action)&&current.pickup_worker_id!==user.id)return res.status(403).json({error:'Solo la persona asignada a esta recogida puede actualizarla.'});
 if(!canManage){
  const delivery=['accept_assignment','acknowledge_assignment','reject_assignment','confirm','prepare','dispatch','arrive','deliver','mark_paid','report_incident','acknowledge_pickup_reminder','adjust_rental_schedule','set_pricing_mode'].includes(action)&&current.delivery_worker_id===user.id;
  const pickup=['dispatch_pickup','arrive_pickup','collect','mark_paid','report_incident','acknowledge_pickup_reminder','adjust_rental_schedule','set_pricing_mode'].includes(action)&&current.pickup_worker_id===user.id;
  if(!delivery&&!pickup)return res.status(403).json({error:'Solo puedes actualizar las entregas o recogidas que te asignaron en esta empresa.'});
 }
 if(action==='report_incident'){
  if(!canManage&&current.delivery_worker_id!==user.id&&current.pickup_worker_id!==user.id)return res.status(403).json({error:'Solo el trabajador asignado puede reportar una incidencia de este alquiler.'});
  if(['cancelled','available'].includes(current.status))return res.status(409).json({error:'No se pueden registrar incidencias en un expediente cerrado.'});
  const types={customer_unavailable:'Cliente no disponible',wrong_address:'Dirección incorrecta',delivery_issue:'Problema con la entrega',pickup_issue:'Problema con la recogida',machine_damage:'Daño o falla de la lavadora',schedule_change:'Solicitud de cambio de horario',other:'Otra incidencia'};
  const incidentType=cleanText(body.incident_type,40),description=cleanText(body.description,1200);
  if(!Object.prototype.hasOwnProperty.call(types,incidentType))return res.status(400).json({error:'Selecciona un tipo de incidencia válido.'});
  if(description.length<5)return res.status(400).json({error:'Describe brevemente lo ocurrido (mínimo 5 caracteres).'});
  await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
   values(${business.organization_id},${businessId},${id},${user.id},'worker_incident',${current.status},${current.status},${sql.json({incident_type:incidentType,incident_label:types[incidentType],description,reported_by:user.id})})`;
  return res.status(200).json({order:current,message:'Incidencia enviada a administración y guardada en el historial del alquiler.'});
 }
   if(action==='acknowledge_assignment'){
  if(current.delivery_worker_id!==user.id)return res.status(403).json({error:'Solo el trabajador asignado puede confirmar que vio esta notificación.'});
  if(['cancelled','collected','inspected','available'].includes(current.status))return res.status(409).json({error:'Este pedido ya no está activo.'});
  const [prior]=await sql`select id from rental_order_events where rental_order_id=${id} and rental_business_id=${businessId} and actor_id=${user.id} and event_type='worker_assignment_acknowledged' and details->>'worker_id'=${user.id} limit 1`;
  if(!prior)await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
   values(${business.organization_id},${businessId},${id},${user.id},'worker_assignment_acknowledged',${current.status},${current.status},${sql.json({worker_id:user.id})})`;
  return res.status(200).json({order:current,acknowledged:true,message:'Notificación entendida. El pedido ya está asignado a tu jornada.'});
 }
 if(action==='accept_assignment'){
  if(current.delivery_worker_id!==user.id)return res.status(403).json({error:'Solo la persona asignada puede aceptar esta tarea.'});
  if(!['received','confirmed','washer_assigned','preparing'].includes(current.status))return res.status(409).json({error:'Esta tarea ya no está disponible para aceptación.'});
  const result=await sql.begin(async tx=>{
   const [locked]=await tx`select * from rental_orders where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} for update`;
   if(!locked||locked.delivery_worker_id!==user.id)throw Object.assign(new Error('La asignación cambió. Actualiza la pantalla.'),{status:409});
   if(!['received','confirmed','washer_assigned','preparing'].includes(locked.status))throw Object.assign(new Error('Esta tarea ya no está disponible para aceptación.'),{status:409});
   const [prior]=await tx`select id from rental_order_events where rental_order_id=${id} and rental_business_id=${businessId} and actor_id=${user.id} and event_type='confirm' and details->>'source'='assigned_worker_confirmation' limit 1`;
   const next=locked.status==='received'?'confirmed':locked.status;
   const [order]=next!==locked.status
    ?await tx`update rental_orders set status=${next},updated_at=now() where id=${id} and status=${locked.status} returning *`
    :[locked];
   if(!prior)await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${id},${user.id},'confirm',${locked.status},${next},${tx.json({worker_id:user.id,source:'assigned_worker_confirmation'})})`;
   return {order,alreadyAccepted:Boolean(prior)};
  });
  return res.status(200).json({order:result.order,accepted:true,alreadyAccepted:result.alreadyAccepted,message:result.alreadyAccepted?'La aceptación ya estaba registrada. La entrega está lista para iniciar.':'Pedido aceptado. Ahora puedes iniciar la entrega.'});
 }
 if(action==='reject_assignment'){
  if(current.delivery_worker_id!==user.id)return res.status(403).json({error:'Solo la persona asignada puede rechazar esta tarea.'});
  if(!['received','confirmed','washer_assigned','preparing'].includes(current.status))return res.status(409).json({error:'Esta tarea ya no admite rechazo porque la entrega ya comenzó o cambió de estado.'});
  const reason=cleanText(body.reason,40),reasons={vehicle_issue:'Problema con el transporte',cannot_arrive:'No puedo llegar dentro del tiempo previsto',busy:'Estoy atendiendo otro servicio',temporarily_unavailable:'No estoy disponible temporalmente',other:'Otro motivo'};
  if(!Object.prototype.hasOwnProperty.call(reasons,reason))return res.status(400).json({error:'Selecciona un motivo válido para rechazar el pedido.'});
  const result=await sql.begin(async tx=>{
   const [locked]=await tx`select * from rental_orders where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} for update`;
   if(!locked||locked.delivery_worker_id!==user.id)throw Object.assign(new Error('La asignación cambió. Actualiza la pantalla antes de continuar.'),{status:409});
   if(!['received','confirmed','washer_assigned','preparing'].includes(locked.status))throw Object.assign(new Error('La entrega ya comenzó y no puede rechazarse desde esta pantalla.'),{status:409});
   if(reason==='temporarily_unavailable'){if(user.role==='owner')await tx`update rental_businesses set owner_delivery_enabled=false where id=${businessId}`;else await tx`update rental_business_members set delivery_available=false where rental_business_id=${businessId} and user_id=${user.id} and role='worker'`;}
    const [updated]=await tx`update rental_orders set delivery_worker_id=null,
     worker_assignment_status='pending',worker_assignment_pending_at=now(),manager_acknowledged_at=null,updated_at=now()
     where id=${id} and rental_business_id=${businessId} returning *`;
    await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
     values(${business.organization_id},${businessId},${id},${user.id},'worker_rejected_assignment',${locked.status},${updated.status},
      ${tx.json({worker_id:user.id,reason,reason_label:reasons[reason],assignment_source:'persistent_queue'})})`;
    return {order:updated};
  });
  return res.status(200).json({order:result.order,reassigned:Boolean(result.assignee),message:'El pedido volvió a la cola y se asignará al siguiente trabajador disponible.'});
 }
 if(action==='acknowledge_worker_acceptance'){
   if(!canManage)return res.status(403).json({error:'Solo el administrador de esta empresa puede confirmar la aceptación.'});
   const result=await sql.begin(async tx=>{
    const [locked]=await tx`select * from rental_orders where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} for update`;
    if(!locked)throw Object.assign(new Error('El alquiler ya no existe en esta empresa.'),{status:404});
    const [decision]=locked.delivery_worker_id?await tx`select event_type,details from rental_order_events where rental_order_id=${id} and rental_business_id=${businessId} and actor_id=${locked.delivery_worker_id} and event_type in ('confirm','worker_rejected_assignment') order by created_at desc limit 1`:[null];
    const accepted=decision?.event_type==='confirm'&&decision.details?.source==='assigned_worker_confirmation'&&String(decision.details?.worker_id||locked.delivery_worker_id)===String(locked.delivery_worker_id);
    if(!accepted)return {order:locked,alreadyAcknowledged:Boolean(locked.manager_acknowledged_at),staleNotice:true};
    const [updated]=await tx`update rental_orders set manager_acknowledged_at=coalesce(manager_acknowledged_at,now()),updated_at=now() where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} and manager_acknowledged_at is null returning *`;
    if(updated){
     await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status) values(${business.organization_id},${businessId},${id},${user.id},'manager_acknowledged_worker_acceptance',${locked.status},${locked.status})`;
     return {order:updated,alreadyAcknowledged:false,staleNotice:false};
    }
    const [existing]=await tx`select * from rental_orders where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId}`;
    return {order:existing,alreadyAcknowledged:true,staleNotice:false};
   });
   return res.status(200).json({order:result.order,acknowledged:Boolean(result.order.manager_acknowledged_at),alreadyAcknowledged:result.alreadyAcknowledged,staleNotice:result.staleNotice});
  }
  if(action==='acknowledge_pickup_reminder'){
   if(!canManage&&current.delivery_worker_id!==user.id&&current.pickup_worker_id!==user.id)return res.status(403).json({error:'No tienes permiso para confirmar este recordatorio.'});
   const kind=body.reminder_type==='due'?'due':'15m';
   if(!['delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived'].includes(current.status))return res.status(409).json({error:'Este alquiler ya no está activo.'});
   const [order]=await sql`insert into rental_order_reminder_acknowledgements(organization_id,rental_business_id,rental_order_id,user_id,reminder_type) values(${business.organization_id},${businessId},${id},${user.id},${kind}) on conflict(rental_order_id,user_id,reminder_type) do update set acknowledged_at=now() returning *`;
   await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details) values(${business.organization_id},${businessId},${id},${user.id},'pickup_reminder_acknowledged',${current.status},${current.status},${sql.json({reminder_type:kind})})`;
   return res.status(200).json({order});
  }
 if(action==='set_pricing_mode'){
  if(!canChangeRentalPricing(current)||!current.delivered_at)return res.status(409).json({error:'La modalidad de cobro solo se puede cambiar antes de registrar la recogida de la lavadora.'});
  const mode=String(body.pricing_mode||'');
  if(!['fixed','open_ended','half_day','full_day'].includes(mode))return res.status(400).json({error:'Selecciona una modalidad de cobro válida.'});
  const [settings]=await sql`select hourly_rate,minimum_hours from rental_settings where organization_id=${business.organization_id} and rental_business_id=${businessId}`;
  const rate=Number(settings?.hourly_rate)||3000,minimum=Math.max(4,Number(settings?.minimum_hours)||4);
  const deliveredAt=new Date(current.delivered_at);
  if(Number.isNaN(deliveredAt.getTime()))return res.status(409).json({error:'La hora real de entrega no es válida. Corrige la entrega antes de cambiar el cobro.'});
  const configuredHours=Math.max(minimum,Math.min(720,Number(current.fixed_hours)||Number(current.hours)||minimum));
  let nextHours=configuredHours,nextPickup=null,nextAmount=Number(current.amount)||0,nextDuration=mode==='open_ended'?'open_ended':'fixed';
  if(mode==='fixed'){
   nextHours=configuredHours;
   nextPickup=new Date(deliveredAt.getTime()+nextHours*3600000).toISOString();
   nextAmount=Math.round(rate*nextHours);
  }else if(mode==='half_day'){
   const localParts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(deliveredAt);
   const part=type=>localParts.find(item=>item.type===type)?.value||'';
   const today=part('year')+'-'+part('month')+'-'+part('day');
   const tomorrowDate=new Date(today+'T12:00:00Z');tomorrowDate.setUTCDate(tomorrowDate.getUTCDate()+1);
   const tomorrow=tomorrowDate.toISOString().slice(0,10);
   nextPickup=new Date(tomorrow+'T07:30:00-05:00').toISOString();
   nextHours=Math.max(1,Math.ceil((new Date(nextPickup).getTime()-deliveredAt.getTime())/3600000));
   nextAmount=15000;
  }else if(mode==='full_day'){
   nextHours=24;nextPickup=new Date(deliveredAt.getTime()+24*3600000).toISOString();nextAmount=30000;
  }
  const updated=await sql.begin(async tx=>{
   const [locked]=await tx`select * from rental_orders where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} for update`;
   if(!canChangeRentalPricing(locked)||!locked.delivered_at)throw Object.assign(new Error('La lavadora ya fue recogida o el alquiler dejó de estar activo. No se puede cambiar su modalidad de cobro.'),{status:409});
   if(new Date(locked.delivered_at).getTime()!==deliveredAt.getTime())throw Object.assign(new Error('La hora de entrega cambió. Actualiza el expediente antes de aplicar la modalidad.'),{status:409});
   const [order]=await tx`update rental_orders set pricing_mode=${mode},fixed_hours=coalesce(fixed_hours,${configuredHours}),duration_mode=${nextDuration},hours=${nextHours},amount=${nextAmount},pickup_at=${nextPickup},updated_at=now() where id=${id} and rental_business_id=${businessId} and collected_at is null and status in ('delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived') returning *`;
   if(!order)throw Object.assign(new Error('La recogida ya fue registrada. No se modificó el alquiler.'),{status:409});
   await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${id},${user.id},'rental_pricing_mode_changed',${locked.status},${locked.status},${tx.json({old_mode:locked.pricing_mode||'fixed',new_mode:mode,delivered_at:order.delivered_at,pickup_at:order.pickup_at,hours:order.hours,amount:order.amount})})`;
   return order;
  });
  return res.status(200).json({order:updated,message:mode==='open_ended'?'Tiempo libre activado: se cobrará según las horas reales al recoger la lavadora.':mode==='half_day'?'Medio tiempo aplicado: $15.000 y recogida mañana a las 7:30 a. m.':mode==='full_day'?'Tiempo completo aplicado: $30.000 por 24 horas desde la entrega.':'Tiempo fijo aplicado con la tarifa y duración configuradas.'});
 }
 if(action==='adjust_rental_schedule'){
  if(!canManage&&current.delivery_worker_id!==user.id&&current.pickup_worker_id!==user.id)return res.status(403).json({error:'Solo el trabajador asignado o la administración pueden modificar este horario.'});
  const deliveredAt=new Date(body.delivered_at),mode=body.duration_mode==='open_ended'?'open_ended':'fixed',hours=Number(body.hours);
  if(!current.delivered_at){
   if(!['received','confirmed','washer_assigned','preparing','worker_en_route','worker_arrived'].includes(current.status))return res.status(409).json({error:'La fecha prevista solo puede editarse antes de confirmar la entrega.'});
   if(!body.delivered_at||Number.isNaN(deliveredAt.getTime()))return res.status(400).json({error:'Indica una fecha y hora válida para la entrega prevista.'});
   const updated=await sql.begin(async tx=>{
    const [locked]=await tx`select * from rental_orders where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} and archived_at is null for update`;
    if(!locked||locked.delivered_at||!['received','confirmed','washer_assigned','preparing','worker_en_route','worker_arrived'].includes(locked.status))throw Object.assign(new Error('El pedido ya inició la entrega o cambió de estado. Actualiza el expediente.'),{status:409});
    if(!canManage&&locked.delivery_worker_id!==user.id)throw Object.assign(new Error('Solo el trabajador asignado a la entrega puede cambiar la fecha prevista.'),{status:403});
    const [order]=await tx`update rental_orders set estimated_delivery_at=${deliveredAt.toISOString()},updated_at=now() where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} returning *`;
    if(!order)throw Object.assign(new Error('No se pudo guardar la fecha prevista.'),{status:409});
    const actorName=user.full_name||user.username||'Usuario';
    await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details) values(${business.organization_id},${businessId},${id},${user.id},'rental_schedule_adjusted',${locked.status},${locked.status},${tx.json({actor_name:actorName,old_estimated_delivery_at:locked.estimated_delivery_at,new_estimated_delivery_at:order.estimated_delivery_at,summary:'Se actualizó la fecha y hora prevista de entrega.'})})`;
    return order;
   });
   return res.status(200).json({order:updated,message:'Fecha prevista de entrega actualizada y registrada en el historial.'});
  }
  if(!['delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived'].includes(current.status))return res.status(409).json({error:'El horario solo puede editarse mientras el alquiler está activo.'});
  const [settings]=await sql`select hourly_rate,minimum_hours from rental_settings where organization_id=${business.organization_id} and rental_business_id=${businessId}`;
  const minimum=Math.max(4,Number(settings?.minimum_hours)||4),rate=Number(settings?.hourly_rate)||3000;
  if(!body.delivered_at||Number.isNaN(deliveredAt.getTime())||(mode==='fixed'&&(!Number.isInteger(hours)||hours<minimum||hours>720)))return res.status(400).json({error:'Indica una hora de entrega válida y una duración entre '+minimum+' y 720 horas, o selecciona tiempo libre.'});
  const updated=await sql.begin(async tx=>{
   const [locked]=await tx`select * from rental_orders where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} for update`;
   if(!locked||!locked.delivered_at||!['delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived'].includes(locked.status))throw Object.assign(new Error('El alquiler ya no está activo o no permite editar el horario.'),{status:409});
   if(!canManage&&locked.delivery_worker_id!==user.id&&locked.pickup_worker_id!==user.id)throw Object.assign(new Error('Ya no tienes asignado este servicio.'),{status:403});
   const nextHours=mode==='fixed'?hours:Number(locked.hours)||minimum;
   const nextPickup=mode==='fixed'?new Date(deliveredAt.getTime()+nextHours*3600000).toISOString():null;
   const [order]=await tx`update rental_orders set delivered_at=${deliveredAt.toISOString()},duration_mode=${mode},pricing_mode=${mode==='open_ended'?'open_ended':'fixed'},hours=${nextHours},amount=case when ${mode}='fixed' then ${Math.round(rate*nextHours)} else amount end,pickup_at=${nextPickup},updated_at=now() where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} returning *`;
   if(!order)throw Object.assign(new Error('No se pudo guardar el horario del alquiler. Actualiza el expediente e inténtalo de nuevo.'),{status:409});
   const actorName=user.full_name||user.username||'Usuario';
   const summary=mode==='open_ended'?'Se cambió a tiempo libre; la recogida queda sin hora fija.':'Se ajustó la entrega y la recogida se recalculó para '+new Date(nextPickup).toLocaleString('es-CO')+'.';
   await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details) values(${business.organization_id},${businessId},${id},${user.id},'rental_schedule_adjusted',${locked.status},${locked.status},${tx.json({actor_name:actorName,old_delivered_at:locked.delivered_at,new_delivered_at:order.delivered_at,old_hours:locked.hours,new_hours:order.hours,old_duration_mode:locked.duration_mode,new_duration_mode:mode,old_pickup_at:locked.pickup_at,new_pickup_at:order.pickup_at,summary})})`;
   return order;
  });
  return res.status(200).json({order:updated,message:'Horario actualizado y registrado en el historial.'});
 }
 if(action==='adjust_hours'){
  if(!canManage)return res.status(403).json({error:'Solo un administrador puede modificar la duración del alquiler.'});
  const hours=Number(body.hours);
  const [settings]=await sql`select hourly_rate,minimum_hours from rental_settings where organization_id=${business.organization_id} and rental_business_id=${businessId}`;
  const minimum=Math.max(4,Number(settings?.minimum_hours)||4),rate=Number(settings?.hourly_rate)||3000;
  if(!Number.isInteger(hours)||hours<minimum||hours>720)return res.status(400).json({error:'La duración debe ser un número entero entre '+minimum+' y 720 horas.'});
  const updated=await sql.begin(async tx=>{
   const [locked]=await tx`select * from rental_orders where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} for update`;
   if(!locked)throw Object.assign(new Error('Alquiler no encontrado.'),{status:404});
   if(['available','cancelled'].includes(locked.status))throw Object.assign(new Error('No se puede modificar un alquiler finalizado o cancelado.'),{status:409});
   const oldHours=Number(locked.hours),oldAmount=Number(locked.amount),amount=Math.round(rate*hours);
   const [order]=await tx`update rental_orders set hours=${hours},amount=${amount},pickup_at=case when delivered_at is not null then delivered_at+(${hours}::text||' hours')::interval else pickup_at end,updated_at=now() where id=${id} and rental_business_id=${businessId} returning *`;
   await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details) values(${business.organization_id},${businessId},${id},${user.id},'hours_adjusted',${locked.status},${locked.status},${tx.json({old_hours:oldHours,new_hours:hours,hour_delta:hours-oldHours,old_amount:oldAmount,new_amount:amount,old_pickup_at:locked.pickup_at,new_pickup_at:order.pickup_at})})`;
   return order;
  });
  return res.status(200).json({order:updated,message:'Duración y valor actualizados. La recogida se recalculó desde la hora real de entrega.'});
 }
 if(action==='assign_machine'){
  if(!canManage)return res.status(403).json({error:'Acción exclusiva del administrador.'});
  const machineId=cleanText(body.machine_id,64);
  const updated=await sql.begin(async tx=>{
   const [machine]=await tx`select * from rental_machines where id=${machineId} and organization_id=${business.organization_id} and rental_business_id=${businessId} and status='available' and archived_at is null for update`;
   if(!machine)throw Object.assign(new Error('La lavadora no existe o no está disponible en esta empresa.'),{status:409});
   const [order]=await tx`update rental_orders set machine_id=${machine.id},status='washer_assigned',updated_at=now()
    where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} and status in ('received','confirmed','washer_assigned','preparing') returning *`;
   if(!order)throw Object.assign(new Error('La orden cambió de estado. Actualiza e inténtalo de nuevo.'),{status:409});
   await tx`update rental_machines set status='assigned',updated_at=now() where id=${machine.id} and rental_business_id=${businessId}`;
   await tx`insert into rental_machine_events(organization_id,rental_business_id,machine_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${machine.id},${id},${user.id},'reserved','available','assigned',${tx.json({asset_code:machine.asset_code})})`;
   await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${id},${user.id},'machine_assigned',${current.status},'washer_assigned',${tx.json({machine_id:machine.id,asset_code:machine.asset_code})})`;
   return order;
  });
  return res.status(200).json({order:updated});
 }
 if(action==='assign_worker'||action==='assign_pickup_worker'){
  if(!canManage)return res.status(403).json({error:'Acción exclusiva del administrador.'});
  const workerId=cleanText(body.worker_id,64),pickup=action==='assign_pickup_worker';
  const busyStatuses=['received','confirmed','washer_assigned','preparing','worker_en_route','worker_arrived','pickup_en_route','pickup_arrived'];
  const [worker]=await sql`select u.id from users u join rental_business_members bm on bm.user_id=u.id
   where u.id=${workerId} and u.active=true
    and bm.rental_business_id=${businessId} and bm.active=true and bm.role in ('worker','admin')
    and bm.delivery_available=true
    and not exists(select 1 from rental_orders active_order where active_order.rental_business_id=${businessId}
     and active_order.id<>${id} and (active_order.delivery_worker_id=u.id or active_order.pickup_worker_id=u.id)
     and active_order.status=any(${sql.array(busyStatuses)}::text[]))`;
  if(!worker)return res.status(409).json({error:'Ese trabajador no está disponible o ya tiene otra operación activa. Selecciona a otra persona libre.'});
  const next=pickup?'pickup_worker_assigned':(current.status==='confirmed'&&current.machine_id?'washer_assigned':current.status);
  const [updated]=await sql`update rental_orders set
   delivery_worker_id=case when ${pickup} then delivery_worker_id else ${workerId} end,
   pickup_worker_id=case when ${pickup} then ${workerId} else pickup_worker_id end,
   status=${next},worker_assignment_status=case when ${pickup} then worker_assignment_status else 'assigned' end,
   worker_assignment_pending_at=case when ${pickup} then worker_assignment_pending_at else null end,updated_at=now()
   where id=${id} and rental_business_id=${businessId} returning *`;
  await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
   values(${business.organization_id},${businessId},${id},${user.id},${action},${current.status},${next},${sql.json({worker_id:workerId})})`;
  return res.status(200).json({order:updated});
 }
 if(action==='mark_paid'){
  const assignedWorker=current.delivery_worker_id===user.id||current.pickup_worker_id===user.id;
  if(!canManage&&!assignedWorker)return res.status(403).json({error:'Solo el administrador o el trabajador asignado a este alquiler puede confirmar el pago.'});
  if(current.payment_status==='paid')return res.status(409).json({error:'Este alquiler ya figura como pagado.'});
  const method=String(body.payment_method||'other');
  if(!['cash','nequi','transfer','other'].includes(method))return res.status(400).json({error:'Selecciona un medio de pago válido.'});
  const [updated]=await sql`update rental_orders set payment_status='paid',payment_method=${method},paid_at=now(),payment_confirmed_by=${user.id},updated_at=now() where id=${id} and rental_business_id=${businessId} and payment_status='pending' returning *`;
  if(!updated)return res.status(409).json({error:'El estado de pago cambió. Actualiza la información e inténtalo nuevamente.'});
  await sql`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
   values(${business.organization_id},${businessId},${id},${user.id},'payment_received',${current.status},${current.status},${sql.json({payment_method:method,amount:Number(updated.amount)+Number(updated.delivery_fee||0)})})`;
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
 const pickupAt=action==='schedule_pickup'?new Date(body.pickup_at):null;
 if(action==='schedule_pickup'&&(!canManage||!body.pickup_at||Number.isNaN(pickupAt.getTime())||pickupAt.getTime()<=Date.now()))return res.status(400).json({error:'Selecciona una fecha futura para la recogida.'});
 const updated=await sql.begin(async tx=>{
  let [locked]=await tx`select * from rental_orders where id=${id} and organization_id=${business.organization_id} and rental_business_id=${businessId} for update`;
  if(!locked)throw Object.assign(new Error('Alquiler no encontrado.'),{status:404});
  // Repair older accepted assignments: the previous handler recorded the acceptance event
  // but left the order in "received". Promote it before processing the worker's dispatch.
  if(action==='dispatch'&&locked.status==='received'&&locked.delivery_worker_id===user.id){
   const [accepted]=await tx`select id from rental_order_events where rental_order_id=${id} and rental_business_id=${businessId} and actor_id=${user.id} and event_type='confirm' and details->>'source'='assigned_worker_confirmation' limit 1`;
   if(accepted){
    const [promoted]=await tx`update rental_orders set status='confirmed',updated_at=now() where id=${id} and status='received' returning *`;
    if(promoted)locked=promoted;
   }
  }
  let next;
  try{next=nextRentalStatus(locked.status,action)}catch(e){throw Object.assign(e,{status:409})}
  if(['dispatch','arrive','deliver'].includes(action)&&!locked.delivery_worker_id)throw Object.assign(new Error('Asigna un trabajador de entrega antes de avanzar.'),{status:409});
  if(['dispatch','arrive','deliver'].includes(action)&&!locked.machine_id)throw Object.assign(new Error('Asigna una lavadora antes de programar la entrega.'),{status:409});
  if(['dispatch_pickup','arrive_pickup','collect'].includes(action)&&!locked.pickup_worker_id)throw Object.assign(new Error('Asigna un trabajador para la recogida.'),{status:409});
  const [rentalSettings]=action==='collect'&&locked.duration_mode==='open_ended'
   ?await tx`select hourly_rate,minimum_hours from rental_settings where organization_id=${business.organization_id} and rental_business_id=${businessId}`
   :[null];
  const minimumHours=Math.max(4,Number(rentalSettings?.minimum_hours)||4),hourlyRate=Number(rentalSettings?.hourly_rate)||3000;
  const [order]=await tx`update rental_orders set status=${next},
   delivered_at=case when ${next}='delivered' then now() else delivered_at end,
   pickup_worker_id=case when ${next}='delivered' then coalesce(pickup_worker_id,delivery_worker_id) else pickup_worker_id end,
   pickup_at=case when ${next}='delivered' then case when ${locked.duration_mode}='open_ended' then null when ${locked.pricing_mode}='half_day' then (date_trunc('day',now() at time zone 'America/Bogota')+interval '1 day'+time '07:30') at time zone 'America/Bogota' when ${locked.pricing_mode}='full_day' then now()+interval '24 hours' else now()+(${locked.hours}::text||' hours')::interval end when ${next}='pickup_scheduled' then ${pickupAt} else pickup_at end,
   hours=case when ${next}='collected' and ${locked.duration_mode}='open_ended'
    then greatest(${minimumHours},least(720,ceil(extract(epoch from (now()-coalesce(delivered_at,now())))/3600.0)::int))
    else hours end,
   amount=case when ${next}='collected' and ${locked.duration_mode}='open_ended'
    then ${hourlyRate}*greatest(${minimumHours},least(720,ceil(extract(epoch from (now()-coalesce(delivered_at,now())))/3600.0)::int))
    else amount end,
   collected_at=case when ${next}='collected' then now() else collected_at end,updated_at=now()
   where id=${id} and status=${locked.status} returning *`;
  if(!order)throw Object.assign(new Error('El pedido cambió mientras se actualizaba. Vuelve a cargarlo.'),{status:409});
  if(next==='delivered'&&locked.machine_id){
   const [machine]=await tx`update rental_machines set status='rented',updated_at=now()
    where id=${locked.machine_id} and rental_business_id=${businessId} and status='assigned' returning id`;
   if(!machine)throw Object.assign(new Error('La lavadora ya no está reservada para este pedido.'),{status:409});
  }
  if(next==='collected'&&locked.machine_id){
   const [machine]=await tx`update rental_machines set status='available',
    cumulative_rental_hours=cumulative_rental_hours+${order.hours},updated_at=now()
    where id=${locked.machine_id} and rental_business_id=${businessId} and status='rented' returning id`;
   if(!machine)throw Object.assign(new Error('La lavadora no está registrada como alquilada; no se pudo liberar al recogerla.'),{status:409});
  }
  if(next==='available'&&locked.machine_id){
   const machineStatus=body.machine_condition==='maintenance'?'maintenance':'available';
   const [machine]=await tx`update rental_machines set status=${machineStatus},
    cumulative_rental_hours=cumulative_rental_hours+case when status='rented' then ${locked.hours} else 0 end,
    last_maintenance_at=case when ${machineStatus}='maintenance' then current_date else last_maintenance_at end,updated_at=now()
    where id=${locked.machine_id} and rental_business_id=${businessId} and status in ('rented','available') returning id`;
   if(!machine)throw Object.assign(new Error('La lavadora ya fue asignada a otro alquiler; no se modificó su inventario.'),{status:409});
  }
  if(next==='cancelled'&&locked.machine_id){
   await tx`update rental_machines set status='available',updated_at=now()
    where id=${locked.machine_id} and rental_business_id=${businessId} and status='assigned'`;
  }
  if(locked.machine_id&&['delivered','collected','available','cancelled'].includes(next)){
   const from=next==='delivered'?'assigned':next==='collected'?'rented':next==='available'?'rented':'assigned';
   const to=next==='delivered'?'rented':(body.machine_condition==='maintenance'?'maintenance':'available');
   await tx`insert into rental_machine_events(organization_id,rental_business_id,machine_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${locked.machine_id},${id},${user.id},${action},${from},${to},${tx.json({hours:locked.hours})})`;
  }
  if(action==='dispatch_pickup'&&![10,15,20,30,45,60].includes(Number(body.eta_minutes)))throw Object.assign(new Error('Selecciona un tiempo estimado de llegada válido.'),{status:400});
  const eventDetails=action==='dispatch_pickup'?{eta_minutes:Number(body.eta_minutes),eta_at:new Date(Date.now()+Number(body.eta_minutes)*60000).toISOString(),customer_message:'Hemos salido para recoger tu lavadora. Calculamos llegar en aproximadamente '+Number(body.eta_minutes)+' minutos.'}:action==='collect'&&locked.duration_mode==='open_ended'?{duration_mode:'open_ended',delivered_at:locked.delivered_at,collected_at:order.collected_at,billed_hours:order.hours,hourly_rate:hourlyRate,final_amount:order.amount,calculation:'ceil(real_elapsed_hours), minimum_hours enforced'}:{};
  await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
   values(${business.organization_id},${businessId},${id},${user.id},${action},${locked.status},${next},${tx.json(eventDetails)})`;
  return order;
 });
 return res.status(200).json({order:updated});
});
export default async function(req,res){
 await rentalHandler(req,res);
 if(Number(res.statusCode||200)<400){
  try{
   const businessId=String(req.query?.business_id||req.body?.business_id||'').trim();
   if(req.method==='GET'&&businessId){
    const sql=db();
    const expiryResult=await expireStaleRentalAssignments(sql,{limit:100});
    if(expiryResult.expired)await dispatchRentalNotificationOutbox(sql,{limit:100});
    const [queued]=await sql`select exists(select 1 from rental_orders where rental_business_id=${businessId}
     and delivery_worker_id is null and worker_assignment_status='pending' and archived_at is null
     and status in ('received','confirmed','washer_assigned','preparing')) as has_pending`;
    if(queued?.has_pending){
     const result=await dispatchPendingRentalAssignments(sql,{businessId,limit:20});
     if(result.assigned.length)await dispatchRentalNotificationOutbox(sql,{limit:40});
    }
   }
   if(['POST','PATCH'].includes(req.method)){
    await ensureSchema();await ensureRentalSchema();
    const action=String(req.body?.action||'');
    if(req.method==='PATCH'&&req.body?.id&&['deliver','release','cancel','reject_assignment','assign_worker'].includes(action)&&businessId)await dispatchPendingRentalAssignments(db(),{businessId,limit:20});
    if(req.method==='POST'&&businessId)await dispatchPendingRentalAssignments(db(),{businessId,limit:20});
    if(req.method==='PATCH'&&req.body?.id&&['deliver','schedule_pickup','claim_pickup','reschedule_pickup','adjust_delivered_at','adjust_hours','dispatch_pickup','collect','cancel','release','adjust_rental_schedule'].includes(action))await syncRentalPickupReminders(String(req.body.id));
    await dispatchRentalNotificationOutbox(db(),{limit:40});
   }
  }catch(error){console.error('rental assignment/notification dispatch:',error)}
 }
}
