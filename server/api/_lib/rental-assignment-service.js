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
