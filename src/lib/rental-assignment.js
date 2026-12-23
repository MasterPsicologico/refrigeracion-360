export function hasWorkerAcceptedAssignment(order,workerId=order?.delivery_worker_id){
 if(!order||!workerId||!Array.isArray(order.events))return false;
 const decisions=order.events.filter(event=>['confirm','worker_rejected_assignment'].includes(event?.event_type)&&String(event?.actor_id||event?.details?.worker_id||'')===String(workerId));
 const latest=decisions.reduce((current,event)=>!current||Date.parse(event.created_at||0)>=Date.parse(current.created_at||0)?event:current,null);
 return Boolean(latest?.event_type==='confirm'&&latest?.details?.source==='assigned_worker_confirmation'&&String(latest.details.worker_id||latest.actor_id||'')===String(workerId));
}
export function isPendingWorkerAssignment(order,userId){
 return Boolean(order&&userId&&String(order.delivery_worker_id||'')===String(userId)&&['received','confirmed','washer_assigned','preparing'].includes(order.status)&&!hasWorkerAcceptedAssignment(order,userId));
}
