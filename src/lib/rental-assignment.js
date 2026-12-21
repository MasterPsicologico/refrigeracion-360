export function hasWorkerAcceptedAssignment(order,workerId=order?.delivery_worker_id){
 if(!order||!workerId||!Array.isArray(order.events))return false;
 return order.events.some(event=>event?.event_type==='confirm'&&event?.details?.source==='assigned_worker_confirmation'&&String(event.details.worker_id||'')===String(workerId));
}
export function isPendingWorkerAssignment(order,userId){
 return Boolean(order&&userId&&String(order.delivery_worker_id||'')===String(userId)&&['received','confirmed','washer_assigned','preparing'].includes(order.status)&&!hasWorkerAcceptedAssignment(order,userId));
}
