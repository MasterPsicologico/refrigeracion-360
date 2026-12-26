import {createHash,randomBytes} from 'node:crypto';
import {db} from '../_lib/db.js';
import {ensureSchema} from '../_lib/schema.js';
import {ensureRentalSchema} from '../_lib/rental-schema.js';
import {handler,only} from '../_lib/auth.js';
const clean=(v,max=160)=>typeof v==='string'?v.trim().slice(0,max):'';
export default handler(async(req,res)=>{
 await ensureSchema();await ensureRentalSchema();
 const sql=db();
 if(req.method==='PATCH'){
  const body=req.body||{},requestId=clean(body.request_id,64),token=clean(body.edit_token,128),scheduled=body.scheduled_delivery_at?new Date(body.scheduled_delivery_at):null;
  if(!requestId||!token||!scheduled||Number.isNaN(scheduled.getTime())||scheduled.getTime()<=Date.now())return res.status(400).json({error:'Selecciona una fecha y hora futura válida.'});
  const tokenHash=createHash('sha256').update(token).digest('hex');
  const updated=await sql.begin(async tx=>{
   const [request]=await tx`select * from rental_public_requests where id=${requestId} and edit_token_hash=${tokenHash} for update`;
   if(!request)throw Object.assign(new Error('No se pudo validar el enlace privado de esta solicitud.'),{status:403});
   let oldSchedule=request.scheduled_delivery_at||null;
   if(request.converted_order_id){
    const [order]=await tx`select * from rental_orders where id=${request.converted_order_id} and rental_business_id=${request.rental_business_id} and organization_id=${request.organization_id} for update`;
    if(!order||order.delivered_at||!['received','confirmed','washer_assigned','preparing'].includes(order.status))throw Object.assign(new Error('La entrega ya comenzó o se completó. Comunícate con la empresa para solicitar otro cambio.'),{status:409});
    oldSchedule=order.estimated_delivery_at||oldSchedule;
    const [updatedOrder]=await tx`update rental_orders set estimated_delivery_at=${scheduled.toISOString()},updated_at=now() where id=${order.id} returning *`;
    await tx`insert into rental_order_events(organization_id,rental_business_id,rental_order_id,actor_id,event_type,from_status,to_status,details) values(${request.organization_id},${request.rental_business_id},${order.id},null,'rental_schedule_adjusted',${order.status},${order.status},${tx.json({actor_name:'Cliente · enlace privado',old_estimated_delivery_at:oldSchedule,new_estimated_delivery_at:updatedOrder.estimated_delivery_at,summary:'El cliente actualizó la fecha y hora solicitada antes de iniciar la entrega.'})})`;
   }else if(!['pending','contacted'].includes(request.status)){
    throw Object.assign(new Error('La solicitud ya fue cerrada. Comunícate con la empresa para cambiar la programación.'),{status:409});
   }
   const [saved]=await tx`update rental_public_requests set scheduled_delivery_at=${scheduled.toISOString()},updated_at=now() where id=${requestId} returning *`;
   await tx`insert into rental_public_request_events(organization_id,rental_business_id,request_id,actor_source,event_type,details) values(${request.organization_id},${request.rental_business_id},${request.id},'customer_link','schedule_changed',${tx.json({old_scheduled_delivery_at:oldSchedule,new_scheduled_delivery_at:saved.scheduled_delivery_at,order_updated:Boolean(request.converted_order_id)})})`;
   return saved;
  });
  return res.status(200).json({request:{id:updated.id,scheduled_delivery_at:updated.scheduled_delivery_at},message:'La fecha y hora de entrega fueron actualizadas.'});
 }
 if(req.method==='GET'){
  const rows=await sql`select b.id as business_id,b.name as business_name,b.service_city as city,b.service_department as department,b.service_latitude as latitude,b.service_longitude as longitude,b.is_default
   from rental_businesses b where b.active=true and b.service_area_enabled=true and coalesce(b.service_city,'')<>'' and coalesce(b.service_department,'')<>'' order by b.is_default desc,b.name`;
  const cities=[...new Map(rows.map(x=>[(x.city+'|'+x.department).toLocaleLowerCase('es'),{city:x.city,department:x.department,latitude:x.latitude,longitude:x.longitude,business_id:x.business_id,business_name:x.business_name}])).values()];
  return res.status(200).json({cities,default_city:cities.find(x=>x.city.toLowerCase()==='aguachica'&&x.department.toLowerCase()==='cesar')||cities[0]||null});
 }
 if(!only(req,res,'POST'))return;
 const body=req.body||{},name=clean(body.name,100),phone=clean(body.whatsapp,32),address=clean(body.address,300),city=clean(body.city,100),department=clean(body.department,100);
 const scheduled=body.scheduled_delivery_at?new Date(body.scheduled_delivery_at):null;
 if(!scheduled||Number.isNaN(scheduled.getTime())||scheduled.getTime()<=Date.now())return res.status(400).json({error:'Selecciona una fecha y hora futura para recibir la lavadora.'});
 const whatsappOptIn=body.whatsapp_opt_in===true;
 const lat=body.latitude==null||body.latitude===''?null:Number(body.latitude),lng=body.longitude==null||body.longitude===''?null:Number(body.longitude);
 if(name.length<2||phone.replace(/\D/g,'').length<8||address.length<5||city.length<2||department.length<2)return res.status(400).json({error:'Completa nombre, dirección, WhatsApp y ciudad.'});
 if((lat===null)!==(lng===null)||(lat!==null&&(!Number.isFinite(lat)||lat < -90||lat>90||!Number.isFinite(lng)||lng < -180||lng>180)))return res.status(400).json({error:'La ubicación GPS no es válida.'});
 const [business]=await sql`select id,organization_id,name from rental_businesses where active=true and service_area_enabled=true and lower(service_city)=lower(${city}) and lower(service_department)=lower(${department}) order by is_default desc,created_at asc limit 1`;
 if(!business)return res.status(409).json({error:'Todavía no hay una empresa habilitada para prestar servicio en esa ciudad.'});
 const ip=String(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'').split(',')[0].trim();
 const fingerprint=createHash('sha256').update(ip+'|r360-rental-public').digest('hex').slice(0,20),source='public_landing:'+fingerprint;
 const [rate]=await sql`select count(*)::int as total from rental_public_requests where source=${source} and created_at>now()-interval '15 minutes'`;
 if(Number(rate?.total||0)>=5)return res.status(429).json({error:'Recibimos varias solicitudes desde esta conexión. Espera unos minutos e inténtalo de nuevo.'});
 const editToken=randomBytes(32).toString('hex'),editTokenHash=createHash('sha256').update(editToken).digest('hex');
 const [created]=await sql`insert into rental_public_requests(organization_id,rental_business_id,customer_name,phone,address,city,department,latitude,longitude,whatsapp_opt_in,source,scheduled_delivery_at,edit_token_hash)
  values(${business.organization_id},${business.id},${name},${phone},${address},${city},${department},${lat},${lng},${whatsappOptIn},${source},${scheduled.toISOString()},${editTokenHash}) returning id,status,created_at,scheduled_delivery_at`;
 await sql`insert into rental_public_request_events(organization_id,rental_business_id,request_id,actor_source,event_type,details) values(${business.organization_id},${business.id},${created.id},'customer','created',${sql.json({scheduled_delivery_at:created.scheduled_delivery_at,source:'public_landing'})})`;
 return res.status(201).json({request:{id:created.id,status:created.status,created_at:created.created_at,scheduled_delivery_at:created.scheduled_delivery_at,edit_token:editToken},business:{name:business.name},message:'Solicitud recibida. La empresa se comunicará contigo por WhatsApp.'});
});
