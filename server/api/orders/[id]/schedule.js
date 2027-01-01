import { db } from '../../_lib/db.js';
import { ensureSchema } from '../../_lib/schema.js';
import { handler, requireUser, admin, only, requirePermission } from '../../_lib/auth.js';
import {requirePlatformSuperAdmin} from '../../_lib/platform-access.js';
import { proposeAppointment, respondAppointment, dispatchPendingNotifications } from '../../_lib/appointment-service.js';

export default handler(async (req,res)=>{
  await ensureSchema();
  const me=await requireUser(req);
  if(me.role!=='technician')await requirePlatformSuperAdmin(me);
  const sql=db();
  const orderId=String(req.query?.id||'');
  if(req.method==='GET'){
    await requirePermission(me,'orders.view');
    const [order]=await sql`select id,assigned_to from service_orders where id=${orderId} and organization_id=${me.organization_id}`;
    if(!order)return res.status(404).json({error:'Orden no encontrada.'});
    if(me.role==='technician'&&order.assigned_to!==me.id)return res.status(403).json({error:'Esta orden no está asignada a tu usuario.'});
    const proposals=await sql`select id,proposed_by,proposed_date,time_window,state,customer_accepted_at,technician_accepted_at,expires_at,created_at,responded_at
      from appointment_proposals where organization_id=${me.organization_id} and order_id=${orderId} order by created_at desc limit 20`;
    return res.json({proposals});
  }
  if(!only(req,res,'POST'))return;
  const body=req.body||{};
  if(body.action==='propose'){
    const [order]=await sql`select id,assigned_to from service_orders where id=${orderId} and organization_id=${me.organization_id}`;
    if(!order)return res.status(404).json({error:'Orden no encontrada.'});
    if(me.role==='technician'&&order.assigned_to!==me.id)return res.status(403).json({error:'Solo puedes programar órdenes asignadas a tu usuario.'});
    if(!['owner','admin','technician'].includes(me.role))return res.status(403).json({error:'No tienes permiso para proponer citas.'});
    if(me.role==='technician'&&!order.assigned_to)return res.status(409).json({error:'Asigna la orden antes de proponer una cita.'});
    const proposal=await sql.begin(tx=>proposeAppointment(tx,{organizationId:me.organization_id,orderId,actor:me.role==='technician'?'technician':'admin',date:body.date,timeWindow:body.time_window,userId:me.id}));
    const delivery=await dispatchPendingNotifications(sql);
    return res.status(201).json({proposal,delivery});
  }
  if(body.action==='respond'){
    if(!['owner','admin','technician'].includes(me.role))return res.status(403).json({error:'No tienes permiso para responder esta propuesta.'});
    if(body.response==='accept' && me.role!=='technician')return res.status(403).json({error:'La aceptación técnica debe realizarla el técnico asignado; el administrador no puede sustituir su consentimiento.'});
    if(me.role==='technician'){
      const [proposalOrder]=await sql`select o.assigned_to from appointment_proposals p join service_orders o on o.id=p.order_id and o.organization_id=p.organization_id
        where p.id=${body.proposal_id} and p.organization_id=${me.organization_id}`;
      if(!proposalOrder || proposalOrder.assigned_to!==me.id)return res.status(403).json({error:'Solo el técnico asignado puede responder esta propuesta.'});
    }
    const result=await sql.begin(tx=>respondAppointment(tx,{organizationId:me.organization_id,proposalId:body.proposal_id,actor:me.role==='technician'?'technician':'admin',action:body.response,userId:me.id}));
    const delivery=await dispatchPendingNotifications(sql);
    return res.json({result,delivery});
  }
  return res.status(400).json({error:'Acción inválida. Usa propose o respond.'});
});
