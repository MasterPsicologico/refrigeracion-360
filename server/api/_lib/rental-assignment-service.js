/**
 * Assigns queued rental orders to genuinely free delivery workers.
 * The business row serializes dispatchers; membership/order row locks protect
 * the assignment when several requests finish at the same time.
 */
export async function dispatchPendingRentalAssignments(sql,{businessId,limit=20,preferredWorkerId=null}={}){
 if(!businessId)return {assigned:[],pending:0};
 return sql.begin(async tx=>{
  const [business]=await tx`select id,organization_id,created_by,owner_delivery_enabled
   from rental_businesses where id=${businessId} and active=true for update`;
  if(!business)return {assigned:[],pending:0};
  const assigned=[];
  const busyStatuses=['received','confirmed','washer_assigned','preparing','worker_en_route','worker_arrived','pickup_en_route','pickup_arrived'];
  for(let i=0;i<Math.max(1,Math.min(100,Number(limit)||20));i++){
   const [queued]=await tx`select * from rental_orders
    where organization_id=${business.organization_id} and rental_business_id=${businessId}
     and delivery_worker_id is null and worker_assignment_status='pending'
     and archived_at is null and status in ('received','confirmed','washer_assigned','preparing')
    order by worker_assignment_pending_at asc nulls last,created_at asc,id asc
    limit 1 for update skip locked`;
   if(!queued)break;
   const [worker]=await tx`select u.id,u.full_name from rental_business_members bm
    join users u on u.id=bm.user_id
    where bm.rental_business_id=${businessId} and bm.organization_id=${business.organization_id}
     and bm.active=true and bm.role='worker' and bm.delivery_available=true and u.active=true
     and not exists(select 1 from rental_orders busy where busy.rental_business_id=${businessId}
      and (busy.delivery_worker_id=u.id or busy.pickup_worker_id=u.id)
      and busy.status=any(${tx.array(busyStatuses)}::text[]))
    order by case when ${preferredWorkerId}::text is not null and u.id::text=${preferredWorkerId}::text then 0 else 1 end,
     (select count(*) from rental_orders assigned_order where assigned_order.rental_business_id=${businessId} and assigned_order.delivery_worker_id=u.id),
     (select max(last_order.created_at) from rental_orders last_order where last_order.rental_business_id=${businessId} and last_order.delivery_worker_id=u.id) asc nulls first,
     u.full_name asc
    limit 1 for update of bm skip locked`;
   const assignee=worker||null,source='automatic_queue';
   if(!assignee)break;
   const [order]=await tx`update rental_orders set delivery_worker_id=${assignee.id},
    status=case when machine_id is not null and status in ('received','confirmed') then 'washer_assigned' else status end,
    worker_assignment_status='assigned',worker_assignment_pending_at=null,updated_at=now()
    where id=${queued.id} and delivery_worker_id is null and worker_assignment_status='pending'
    returning *`;
   if(!order)continue;
   await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${business.organization_id},${businessId},${order.id},null,'assign_worker',${queued.status},${order.status},
     ${tx.json({worker_id:assignee.id,worker_name:assignee.full_name,source,queue_waiting_since:queued.worker_assignment_pending_at||queued.created_at})})`;
   assigned.push({order_id:order.id,worker_id:assignee.id,worker_name:assignee.full_name});
  }
  const [remaining]=await tx`select count(*)::int as total from rental_orders
   where rental_business_id=${businessId} and delivery_worker_id is null and worker_assignment_status='pending'
    and archived_at is null and status in ('received','confirmed','washer_assigned','preparing')`;
  const [workerStats]=await tx`select count(*) filter(where bm.delivery_available=true and bm.active=true and u.active=true)::int as enabled, count(*) filter(where bm.delivery_available=true and bm.active=true and u.active=true and not exists(select 1 from rental_orders busy where busy.rental_business_id=${businessId} and (busy.delivery_worker_id=u.id or busy.pickup_worker_id=u.id) and busy.status=any(${tx.array(busyStatuses)}::text[])))::int as free from rental_business_members bm join users u on u.id=bm.user_id where bm.rental_business_id=${businessId} and bm.organization_id=${business.organization_id} and bm.role='worker'`;
  return {assigned,pending:Number(remaining?.total||0),enabledWorkers:Number(workerStats?.enabled||0),freeWorkers:Number(workerStats?.free||0)};
 });
}

/**
 * Expires rental reservations after three hours when the assigned worker has
 * neither explicitly accepted the delivery nor another worker has taken the
 * rejected assignment from the persistent queue.
 *
 * Only pre-delivery orders are eligible. Delivered/rented machines are never
 * released by this job.
 */
export async function expireStaleRentalAssignments(sql,{limit=100}={}){
 return sql.begin(async tx=>{
  const expired=await tx`select r.*,m.asset_code as machine_code
   from rental_orders r
   left join rental_machines m on m.id=r.machine_id
   where r.archived_at is null
    and r.status in ('received','confirmed','washer_assigned','preparing')
    and (
     (r.delivery_worker_id is not null
      and r.worker_assignment_status='assigned'
      and r.worker_assignment_assigned_at is not null
      and r.worker_assignment_assigned_at<=now()-interval '3 hours'
      and not exists(
       select 1 from rental_order_events e
       where e.rental_order_id=r.id and e.rental_business_id=r.rental_business_id
        and e.actor_id=r.delivery_worker_id and e.event_type='confirm'
        and e.details->>'source'='assigned_worker_confirmation'
        and e.details->>'worker_id'=r.delivery_worker_id::text
      ))
     or
     (r.delivery_worker_id is null
      and r.worker_assignment_status='pending'
      and r.worker_assignment_pending_at is not null
      and r.worker_assignment_pending_at<=now()-interval '3 hours')
    )
   order by coalesce(r.worker_assignment_assigned_at,r.worker_assignment_pending_at),r.created_at
   limit ${Math.max(1,Math.min(500,Number(limit)||100))}
   for update of r skip locked`;
  const results=[];
  for(const order of expired){
   const reason=order.delivery_worker_id?'worker_did_not_confirm_within_3_hours':'no_worker_reassigned_within_3_hours';
   const [closed]=await tx`update rental_orders set status='cancelled',archived_at=now(),
    delivery_worker_id=null,worker_assignment_status='pending',worker_assignment_pending_at=null,
    worker_assignment_assigned_at=null,updated_at=now()
    where id=${order.id} and archived_at is null and status=any(${tx.array(['received','confirmed','washer_assigned','preparing'])}::text[])
    returning *`;
   if(!closed)continue;
   if(order.machine_id){
    const [machine]=await tx`update rental_machines set status='available',updated_at=now()
     where id=${order.machine_id} and rental_business_id=${order.rental_business_id} and status='assigned'
     returning id`;
    if(machine)await tx`insert into rental_machine_events(organization_id,rental_business_id,machine_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
     values(${order.organization_id},${order.rental_business_id},${order.machine_id},${order.id},null,'assignment_expired','assigned','available',
      ${tx.json({reason,expired_after_hours:3,asset_code:order.machine_code||null})})`;
   }
   await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${order.organization_id},${order.rental_business_id},${order.id},null,'assignment_expired',${order.status},'cancelled',
     ${tx.json({reason,expired_after_hours:3,previous_worker_id:order.delivery_worker_id||null,machine_id:order.machine_id||null,machine_code:order.machine_code||null})})`;
   results.push({order_id:order.id,machine_code:order.machine_code||null,reason});
  }
  const orphaned=await tx`select m.* from rental_machines m
   where m.status='assigned' and m.archived_at is null
    and not exists(
     select 1 from rental_orders r
     where r.machine_id=m.id and r.rental_business_id=m.rental_business_id
      and r.archived_at is null
      and r.status in ('received','confirmed','washer_assigned','preparing','worker_en_route','worker_arrived','delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived')
    )
   order by m.updated_at asc,m.asset_code asc
   limit ${Math.max(1,Math.min(500,Number(limit)||100))}
   for update of m skip locked`;
  const repaired=[];
  for(const machine of orphaned){
   const [released]=await tx`update rental_machines set status='available',updated_at=now()
    where id=${machine.id} and rental_business_id=${machine.rental_business_id} and status='assigned'
    returning id`;
   if(!released)continue;
   await tx`insert into rental_machine_events(organization_id,rental_business_id,machine_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
    values(${machine.organization_id},${machine.rental_business_id},${machine.id},null,null,'orphaned_assignment_repaired','assigned','available',
     ${tx.json({reason:'No active rental order references this assigned machine; inventory reservation repaired automatically.',asset_code:machine.asset_code})})`;
   repaired.push({machine_id:machine.id,machine_code:machine.asset_code});
  }
  return {expired:results.length,orders:results,repaired_orphaned_machines:repaired.length,repaired_machines:repaired};
 });
}
