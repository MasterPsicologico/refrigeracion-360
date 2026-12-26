export function hasWorkerAcceptedAssignment(order,workerId=order?.delivery_worker_id){
 if(!order||!workerId||!Array.isArray(order.events))return false;
 const decisions=order.events.filter(event=>['confirm','worker_rejected_assignment'].includes(event?.event_type)&&String(event?.actor_id||event?.details?.worker_id||'')===String(workerId));
 const latest=decisions.reduce((current,event)=>!current||Date.parse(event.created_at||0)>=Date.parse(current.created_at||0)?event:current,null);
 return Boolean(latest?.event_type==='confirm'&&latest?.details?.source==='assigned_worker_confirmation'&&String(latest.details.worker_id||latest.actor_id||'')===String(workerId));
}
export function isPendingWorkerAssignment(order,userId){
 if(!order||!userId||String(order.delivery_worker_id||'')!==String(userId)||!Array.isArray(order.events))return false;
 const events=order.events.filter(event=>{
  const worker=String(event?.details?.worker_id||event?.actor_id||'');
  return worker===String(userId)&&['assign_worker','worker_auto_assigned','worker_assignment_acknowledged','worker_rejected_assignment'].includes(event?.event_type);
 });
 const latest=events.reduce((current,event)=>!current||Date.parse(event.created_at||0)>=Date.parse(current.created_at||0)?event:current,null);
 return Boolean(latest&&['assign_worker','worker_auto_assigned'].includes(latest.event_type));
}
