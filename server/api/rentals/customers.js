import {db} from '../_lib/db.js';
import {ensureSchema} from '../_lib/schema.js';
import {ensureRentalSchema} from '../_lib/rental-schema.js';
import {handler,requireUser} from '../_lib/auth.js';
import {cleanText} from '../_lib/rental-domain.js';
import {rentalBusinessAccess} from '../_lib/rental-access.js';

const validFrequency=new Set(['daily','weekly','monthly','occasional','unknown']);
export default handler(async(req,res)=>{
 if(!['GET','POST','PATCH'].includes(req.method)){
  res.setHeader('Allow','GET, POST, PATCH');
  return res.status(405).json({error:'Método no permitido.'});
 }
 await ensureSchema();await ensureRentalSchema();
 const user=await requireUser(req),sql=db(),body=req.body||{};
 const businessId=String(req.query?.business_id||body.business_id||'');
 const access=await rentalBusinessAccess(user,businessId);
 if(!access.canManage)return res.status(403).json({error:'Solo el administrador de esta empresa puede consultar o modificar su cuaderno de clientes.'});
 const business=access.business;
 if(req.method==='GET'){
  const q=cleanText(req.query?.q,100);
  const customers=await sql`select c.*,
    (select count(*)::int from rental_orders o where o.rental_business_id=c.rental_business_id and o.customer_id=c.id) as orders_count,
    (select coalesce(sum(o.amount),0)::numeric(14,2) from rental_orders o where o.rental_business_id=c.rental_business_id and o.customer_id=c.id and o.payment_status<>'refunded') as billed_total
   from rental_customers c
   where c.organization_id=${business.organization_id} and c.rental_business_id=${business.id} and c.archived_at is null
    and (${q}='' or c.full_name ilike '%'||${q}||'%' or c.phone ilike '%'||${q}||'%' or c.address ilike '%'||${q}||'%')
   order by c.last_rental_at desc nulls last,c.full_name limit 30`;
  return res.status(200).json({customers});
 }
 if(req.method==='POST'){
  if(body.action!=='upsert')return res.status(400).json({error:'Acción de cliente no reconocida.'});
  const fullName=cleanText(body.full_name,120),phone=cleanText(body.phone,30).replace(/[^0-9+]/g,'');
  const address=cleanText(body.address,300),city=cleanText(body.city,100),frequency=validFrequency.has(body.frequency)?body.frequency:'unknown';
  if(fullName.length<2||phone.replace(/\D/g,'').length<7)return res.status(400).json({error:'El nombre y un teléfono válido son obligatorios.'});
  const [customer]=await sql`insert into rental_customers(organization_id,rental_business_id,full_name,phone,address,city,frequency,followup_at,notes)
   values(${business.organization_id},${business.id},${fullName},${phone},${address},${city},${frequency},${body.followup_at?new Date(body.followup_at):null},${cleanText(body.notes,2000)})
   on conflict(rental_business_id,phone) do update set full_name=excluded.full_name,address=case when excluded.address='' then rental_customers.address else excluded.address end,
    city=case when excluded.city='' then rental_customers.city else excluded.city end,frequency=excluded.frequency,
    followup_at=excluded.followup_at,notes=excluded.notes,archived_at=null,updated_at=now()
   returning *`;
  return res.status(201).json({customer,message:'Cliente guardado en el cuaderno de esta empresa.'});
 }
 if(body.action==='delete'){
  const id=cleanText(body.id,64);
  if(!/^[0-9a-f-]{36}$/i.test(id))return res.status(400).json({error:'Cliente no válido.'});
  const result=await sql.begin(async tx=>{
   const [customer]=await tx`select * from rental_customers where id=${id} and organization_id=${business.organization_id} and rental_business_id=${business.id} and archived_at is null for update`;
   if(!customer)return {missing:true};
   const orders=await tx`select * from rental_orders where rental_business_id=${business.id} and (customer_id=${id} or (customer_id is null and phone=${customer.phone})) and archived_at is null for update`;
   const active=orders.filter(o=>!['available','cancelled'].includes(o.status));
   if(active.length)throw Object.assign(new Error('Este cliente tiene '+active.length+' servicio(s) todavía activos. Finalízalos o cancélalos antes de eliminar el cliente.'),{status:409});
   let reversedAmount=0,reversedCount=0;
   for(const order of orders){
    const reversed=order.payment_status==='paid';
    if(reversed){reversedAmount+=Number(order.amount)+Number(order.delivery_fee||0);reversedCount++;}
    await tx`update rental_orders set archived_at=now(),payment_status=case when payment_status='paid' then 'refunded' else payment_status end,updated_at=now() where id=${order.id} and rental_business_id=${business.id}`;
    if(reversed)await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
     values(${business.organization_id},${business.id},${order.id},${user.id},'payment_reversed',${order.status},${order.status},${tx.json({reason:'Ficha de cliente eliminada; servicio archivado y recaudo revertido',amount:Number(order.amount)+Number(order.delivery_fee||0),payment_method:order.payment_method,original_paid_at:order.paid_at})})`;
    await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details)
     values(${business.organization_id},${business.id},${order.id},${user.id},'customer_service_archived',${order.status},${order.status},${tx.json({customer_id:id,customer_name:customer.full_name})})`;
   }
   await tx`update rental_customers set archived_at=now(),updated_at=now() where id=${id} and rental_business_id=${business.id}`;
   return {deleted:true,orders:orders.length,reversedCount,reversedAmount};
  });
  if(result.missing)return res.status(404).json({error:'No se encontró la ficha de cliente activa.'});
  return res.status(200).json({...result,message:'Cliente y servicios cerrados archivados. Los recaudos pagados fueron revertidos del total confirmado; el historial conserva cada movimiento.'});
 }
 const id=cleanText(body.id,64);
 if(!/^[0-9a-f-]{36}$/i.test(id))return res.status(400).json({error:'Cliente no válido.'});
 const frequency=body.frequency===undefined?null:(validFrequency.has(body.frequency)?body.frequency:null);
 if(body.frequency!==undefined&&!frequency)return res.status(400).json({error:'Frecuencia de alquiler no válida.'});
 if(body.balance!==undefined&&(!Number.isFinite(Number(body.balance))||Math.abs(Number(body.balance))>100000000))return res.status(400).json({error:'El saldo debe ser un valor numérico válido.'});
 const followup=body.followup_at===undefined?null:(body.followup_at?new Date(body.followup_at):null);
 if(followup&&Number.isNaN(followup.getTime()))return res.status(400).json({error:'La fecha de seguimiento no es válida.'});
 const [customer]=await sql`update rental_customers set
  full_name=coalesce(${body.full_name===undefined?null:cleanText(body.full_name,120)},full_name),
  address=coalesce(${body.address===undefined?null:cleanText(body.address,300)},address),
  city=coalesce(${body.city===undefined?null:cleanText(body.city,100)},city),
  frequency=coalesce(${frequency},frequency),
  followup_at=case when ${body.followup_at!==undefined} then ${followup} else followup_at end,
  notes=coalesce(${body.notes===undefined?null:cleanText(body.notes,2000)},notes),
  balance=coalesce(${body.balance===undefined?null:Number(body.balance)},balance),updated_at=now()
  where id=${id} and organization_id=${business.organization_id} and rental_business_id=${business.id}
   and (${body.balance===undefined} or ${access.role==='owner'} or ${access.role==='admin'})
  returning *`;
 if(!customer)return res.status(404).json({error:'No se encontró el cliente en esta empresa.'});
 return res.status(200).json({customer});
});
