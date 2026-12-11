import { ensureSchema } from '../_lib/schema.js';
import { db } from '../_lib/db.js';
import { handler, requireUser, admin, only } from '../_lib/auth.js';

const isAdmin=u=>['owner','admin'].includes(u.role);
const money=n=>Math.round(Number(n)*100)/100;
export default handler(async(req,res)=>{
 await ensureSchema();
 const me=await requireUser(req),sql=db();
 if(req.method==='GET'){
  if(!['owner','admin','technician'].includes(me.role))return res.status(403).json({error:'No tienes permisos.'});
  const profile=await sql`select user_id,account_holder,nequi_phone,(qr_image_data is not null) as has_qr,updated_at from technician_payment_profiles where organization_id=${me.organization_id} and user_id=${me.id}`;
  if(isAdmin(me)){
   const [technicians,orders,payments,commissions,settlements]=await Promise.all([
    sql`select u.id,u.full_name,p.account_holder,p.nequi_phone,(p.qr_image_data is not null) as has_qr from users u left join technician_payment_profiles p on p.user_id=u.id and p.organization_id=u.organization_id where u.organization_id=${me.organization_id} and u.role='technician' and u.active=true order by u.full_name`,
    sql`select o.id,o.customer_name,o.equipment,o.status,o.assigned_to,u.full_name as technician_name from service_orders o join users u on u.id=o.assigned_to where o.organization_id=${me.organization_id} and u.role='technician' and o.status in ('Terminado','Pagado') order by o.updated_at desc limit 150`,
    sql`select p.*,o.customer_name,o.equipment,u.full_name as technician_name from service_order_payments p join service_orders o on o.id=p.order_id join users u on u.id=p.technician_id where p.organization_id=${me.organization_id} order by p.reported_at desc limit 150`,
    sql`select c.*,o.customer_name,u.full_name as technician_name from technician_commissions c join service_orders o on o.id=c.order_id join users u on u.id=c.technician_id where c.organization_id=${me.organization_id} order by c.created_at desc limit 250`,
    sql`select s.*,u.full_name as technician_name from technician_commission_settlements s join users u on u.id=s.technician_id where s.organization_id=${me.organization_id} order by s.settled_at desc limit 100`
   ]);
   return res.json({profile:profile[0]||null,technicians,orders,payments,commissions,settlements});
  }
  const [orders,payments,commissions,settlements]=await Promise.all([
   sql`select o.id,o.customer_name,o.equipment,o.status,o.quoted_amount from service_orders o where o.organization_id=${me.organization_id} and o.assigned_to=${me.id} and o.status in ('Terminado','Pagado') order by o.updated_at desc limit 100`,
   sql`select p.*,o.customer_name,o.equipment from service_order_payments p join service_orders o on o.id=p.order_id where p.organization_id=${me.organization_id} and p.technician_id=${me.id} order by p.reported_at desc limit 100`,
   sql`select c.*,o.customer_name,o.equipment from technician_commissions c join service_orders o on o.id=c.order_id where c.organization_id=${me.organization_id} and c.technician_id=${me.id} order by c.created_at desc limit 150`,
   sql`select * from technician_commission_settlements where organization_id=${me.organization_id} and technician_id=${me.id} order by settled_at desc limit 50`
  ]);
  return res.json({profile:profile[0]||null,orders,payments,commissions,settlements});
 }
 if(req.method==='POST'){
  const body=req.body||{};
  if(body.action==='save_qr'){
   if(me.role!=='technician')return res.status(403).json({error:'Solo el técnico puede registrar su QR.'});
   const holder=String(body.account_holder||'').trim().slice(0,120),phone=String(body.nequi_phone||'').replace(/[^0-9+]/g,'').slice(0,20);
   const match=typeof body.qr_data_url==='string'?body.qr_data_url.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/):null;
   if(!holder||phone.length<10||!match)return res.status(400).json({error:'Ingresa el titular, un Nequi válido y adjunta la imagen del QR.'});
   const bytes=Buffer.from(match[2],'base64'),type=match[1];
   if(!bytes.length||bytes.length>2*1024*1024)return res.status(413).json({error:'El QR debe pesar máximo 2 MB.'});
   const valid=type==='image/jpeg'?bytes[0]===255&&bytes[1]===216:type==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
   if(!valid)return res.status(400).json({error:'La imagen no coincide con su formato.'});
   await sql`insert into technician_payment_profiles(user_id,organization_id,account_holder,nequi_phone,qr_image_data,qr_image_type) values(${me.id},${me.organization_id},${holder},${phone},${bytes},${type}) on conflict(user_id) do update set account_holder=excluded.account_holder,nequi_phone=excluded.nequi_phone,qr_image_data=excluded.qr_image_data,qr_image_type=excluded.qr_image_type,updated_at=now()`;
   return res.json({ok:true,message:'QR de Nequi guardado.'});
  }
  if(body.action==='report_payment'){
   if(me.role!=='technician')return res.status(403).json({error:'Solo el técnico asignado puede reportar el pago.'});
   const labor=money(body.labor_amount),materials=money(body.materials_amount||0),total=money(body.total_amount);
   if(!body.order_id||!Number.isFinite(labor)||!Number.isFinite(materials)||!Number.isFinite(total)||labor<=0||materials<0||total!==money(labor+materials))return res.status(400).json({error:'Revisa los valores: total debe ser mano de obra más repuestos.'});
   const [order]=await sql`select id,status,assigned_to from service_orders where id=${body.order_id} and organization_id=${me.organization_id}`;
   if(!order||order.assigned_to!==me.id)return res.status(403).json({error:'La orden no está asignada a tu usuario.'});
   if(!['Terminado','Pagado'].includes(order.status))return res.status(409).json({error:'Solo puedes reportar pagos de servicios terminados.'});
   const [existing]=await sql`select id from service_order_payments where order_id=${order.id}`;
   if(existing)return res.status(409).json({error:'Esta orden ya tiene un pago registrado. Solicita revisión administrativa si debes corregirlo.'});
   const [payment]=await sql`insert into service_order_payments(organization_id,order_id,technician_id,labor_amount,materials_amount,total_amount,reported_by,payment_reference,evidence_note) values(${me.organization_id},${order.id},${me.id},${labor},${materials},${total},${me.id},${String(body.payment_reference||'').slice(0,100)||null},${String(body.evidence_note||'').slice(0,500)||null}) returning id,status,labor_amount,materials_amount,total_amount,reported_at`;
   return res.status(201).json({payment});
  }
  return res.status(400).json({error:'Acción no reconocida.'});
 }
 if(req.method==='PATCH'){
  await admin(me);
  const body=req.body||{};
  if(body.action==='verify_payment'){
   const result=await sql.begin(async tx=>{
    const [p]=await tx`select * from service_order_payments where id=${body.payment_id} and organization_id=${me.organization_id} for update`;
    if(!p) return {missing:true};
    if(p.status!=='reported')throw Object.assign(new Error('Este pago ya fue revisado.'),{status:409});
    if(body.approved===true){
     const [updated]=await tx`update service_order_payments set status='verified',verified_by=${me.id},verified_at=now() where id=${p.id} returning *`;
     const commission=money(Number(p.labor_amount)*0.05);
     await tx`insert into technician_commissions(organization_id,payment_id,order_id,technician_id,labor_amount,rate_bps,commission_amount) values(${me.organization_id},${p.id},${p.order_id},${p.technician_id},${p.labor_amount},500,${commission}) on conflict(payment_id) do nothing`;
     await tx`update service_orders set status='Pagado',updated_at=now() where id=${p.order_id} and status='Terminado'`;
     await tx`insert into order_history(order_id,changed_by,status,event_type,details) values(${p.order_id},${me.id},'Pagado','payment_verified',${tx.json({payment_id:p.id,commission_amount:commission})})`;
     return {payment:updated};
    }
    const [updated]=await tx`update service_order_payments set status='rejected',verified_by=${me.id},verified_at=now() where id=${p.id} returning *`;
    return {payment:updated};
   });
   if(result.missing)return res.status(404).json({error:'Pago no encontrado.'});
   return res.json(result);
  }
  if(body.action==='settle_commissions'){
   const tech=String(body.technician_id||''),reference=String(body.payment_reference||'').trim().slice(0,100);
   if(!tech)return res.status(400).json({error:'Selecciona un técnico.'});
   const result=await sql.begin(async tx=>{
    const pending=await tx`select id,commission_amount,created_at from technician_commissions where organization_id=${me.organization_id} and technician_id=${tech} and status='pending' order by created_at for update`;
    const amount=money(pending.reduce((s,x)=>s+Number(x.commission_amount),0));
    if(!pending.length||amount<=0)return {empty:true};
    const dates=pending.map(x=>new Date(x.created_at).toISOString().slice(0,10)).sort();
    const [settlement]=await tx`insert into technician_commission_settlements(organization_id,technician_id,period_start,period_end,amount,payment_reference,settled_by) values(${me.organization_id},${tech},${dates[0]},${dates[dates.length-1]},${amount},${reference||null},${me.id}) returning *`;
    const ids=pending.map(x=>x.id);
    await tx`update technician_commissions set status='settled',settlement_id=${settlement.id},settled_at=now() where id=any(${ids})`;
    return {settlement,commission_count:pending.length};
   });
   if(result.empty)return res.status(409).json({error:'Este técnico no tiene comisiones pendientes.'});
   return res.json(result);
  }
  return res.status(400).json({error:'Acción no reconocida.'});
 }
 res.setHeader('Allow','GET, POST, PATCH');return res.status(405).json({error:'Método no permitido.'});
});
