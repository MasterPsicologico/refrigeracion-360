import {db} from '../_lib/db.js';
import {ensureSchema} from '../_lib/schema.js';
import {ensureRentalSchema} from '../_lib/rental-schema.js';
import {handler,requireUser,only} from '../_lib/auth.js';
import {listRentalBusinesses,rentalBusinessAccess} from '../_lib/rental-access.js';
import {dispatchRentalNotificationOutbox} from '../_lib/rental-notification-service.js';
import {dispatchPendingRentalAssignments} from '../_lib/rental-assignment-service.js';
const clean=v=>typeof v==='string'?v.trim():'';
export default handler(async(req,res)=>{
 const user=await requireUser(req),sql=db();
 if(req.method==='GET'){
  const businesses=await listRentalBusinesses(user);
  const businessId=clean(req.query?.business_id);
  let members=[];
  if(businessId){
   const access=await rentalBusinessAccess(user,businessId),business=access.business;
   if(access.canManage)members=await sql`select m.user_id,u.full_name,u.username,u.role as account_role,m.role as business_role,m.active,m.delivery_available,m.joined_at
    from rental_business_members m join users u on u.id=m.user_id
    where m.rental_business_id=${businessId} and m.active=true order by m.role desc,u.full_name`;
  }
  return res.json({businesses,members});
 }
 if(!only(req,res,'POST'))return;
 // Run schema upgrades only for write operations; read-only dashboard requests must stay fast.
 await ensureSchema();await ensureRentalSchema();
 const body=req.body||{},action=clean(body.action);
 if(action==='create'){
  if(user.role!=='owner')return res.status(403).json({error:'Solo el propietario principal puede crear nuevas empresas.'});
  const name=clean(body.name).slice(0,100);
  if(name.length<2)return res.status(400).json({error:'Escribe un nombre de al menos dos caracteres.'});
  const business=await sql.begin(async tx=>{
   const [created]=await tx`insert into rental_businesses(organization_id,name,created_by)
    values(${user.organization_id},${name},${user.id}) returning id,name,access_code,is_default,active,created_at`;
   await tx`insert into rental_settings(organization_id,rental_business_id) values(${user.organization_id},${created.id})`;
   return created;
  });
  return res.status(201).json({business,message:'Empresa creada. Comparte el código para vincular a tu equipo.'});
 }
 if(action==='join'){
  const code=clean(body.code);
  if(!/^\d{6}$/.test(code))return res.status(400).json({error:'El código debe contener exactamente seis dígitos.'});
  const [attempts]=await sql`select count(*)::int as total from rental_business_join_attempts where user_id=${user.id} and attempted_at>now()-interval '15 minutes'`;
  if(Number(attempts.total)>=10)return res.status(429).json({error:'Has realizado varios intentos. Espera 15 minutos antes de probar otro código.'});
  await sql`insert into rental_business_join_attempts(user_id) values(${user.id})`;
  const [business]=await sql`select id,name,organization_id from rental_businesses where access_code=${code} and active=true`;
  if(!business)return res.status(404).json({error:'No se encontró una empresa disponible para vincular esta cuenta.'});
  if(user.role==='customer')return res.status(403).json({error:'Las cuentas de cliente no pueden vincularse como personal de una empresa.'});
  await sql`insert into rental_business_members(rental_business_id,organization_id,user_id,role)
   values(${business.id},${business.organization_id},${user.id},'worker')
   on conflict(rental_business_id,user_id) do update set role='worker',active=true`;
  const queue=await dispatchPendingRentalAssignments(sql,{businessId:business.id,limit:20,preferredWorkerId:user.id});
  try{await dispatchRentalNotificationOutbox(sql,{limit:40})}catch(error){console.error('new worker queue notification dispatch:',error)}
  return res.status(200).json({business:{id:business.id,name:business.name,membership_role:'worker'},assigned_order:queue.assigned[0]?.order_id||null,message:'Tu cuenta quedó vinculada como trabajador.'});
 }
 const businessId=clean(body.business_id);
 const access=await rentalBusinessAccess(user,businessId);
 if(action==='set_worker_availability'){
  if(!access.canManage)return res.status(403).json({error:'Solo la administración puede gestionar la disponibilidad de los trabajadores.'});
  const workerId=clean(body.worker_id),enabled=body.enabled===true;
  if(!workerId)return res.status(400).json({error:'Selecciona un trabajador válido.'});
  const [member]=await sql`update rental_business_members set delivery_available=${enabled}
   where rental_business_id=${businessId} and organization_id=${access.business.organization_id}
    and user_id=${workerId} and active=true and role='worker' returning user_id`;
  if(!member)return res.status(404).json({error:'No se encontró un trabajador activo vinculado a esta empresa.'});
  const result=enabled?await dispatchPendingRentalAssignments(sql,{businessId,limit:20,preferredWorkerId:workerId}):{assigned:[],pending:0};
  try{await dispatchRentalNotificationOutbox(sql,{limit:40})}catch(error){console.error('admin worker availability notification dispatch:',error)}
  return res.json({ok:true,enabled,assigned_order:result.assigned[0]?.order_id||null,assignments:result.assigned,pending:result.pending});
 }
 if(action==='set_delivery_availability'){
  if(!['owner','worker'].includes(access.role))return res.status(403).json({error:'Solo el propietario o el trabajador puede cambiar su disponibilidad de entregas.'});
  const enabled=body.enabled===true;
  if(access.role==='owner')await sql`update rental_businesses set owner_delivery_enabled=${enabled},updated_at=now() where id=${businessId} and organization_id=${access.business.organization_id}`;
  else {const [member]=await sql`update rental_business_members set delivery_available=${enabled} where rental_business_id=${businessId} and user_id=${user.id} and active=true and role='worker' returning delivery_available`;if(!member)return res.status(403).json({error:'No tienes un vínculo de trabajador activo en esta empresa.'});}
  const result=enabled?await dispatchPendingRentalAssignments(sql,{businessId,limit:20,preferredWorkerId:access.role==='worker'?user.id:null}):{assigned:[],pending:0};
  try{await dispatchRentalNotificationOutbox(sql,{limit:40})}catch(error){console.error('availability notification dispatch:',error)}
  return res.json({ok:true,enabled,assigned_order:result.assigned[0]?.order_id||null,assignments:result.assigned,pending:result.pending});
 }
 if(action==='update_location'){
  if(!access.canManage)return res.status(403).json({error:'Solo el administrador de esta empresa puede editar su cobertura.'});
  const city=clean(body.service_city).slice(0,100),department=clean(body.service_department).slice(0,100),address=clean(body.service_address).slice(0,240);
  const lat=body.service_latitude===''||body.service_latitude==null?null:Number(body.service_latitude),lng=body.service_longitude===''||body.service_longitude==null?null:Number(body.service_longitude);
  if(city.length<2||department.length<2)return res.status(400).json({error:'Indica la ciudad y el departamento donde presta servicio la empresa.'});
  if((lat===null)!==(lng===null)||(lat!==null&&(!Number.isFinite(lat)||lat < -90||lat>90||!Number.isFinite(lng)||lng < -180||lng>180)))return res.status(400).json({error:'Las coordenadas geográficas no son válidas.'});
  const [updated]=await sql`update rental_businesses set service_city=${city},service_department=${department},service_address=${address},service_latitude=${lat},service_longitude=${lng},service_area_enabled=${body.service_area_enabled!==false},updated_at=now() where id=${businessId} and organization_id=${access.business.organization_id} returning id,name,service_city,service_department,service_address,service_latitude,service_longitude,service_area_enabled`;
  return res.json({business:updated,message:'Cobertura geográfica guardada.'});
 }
 if(action==='rotate_code'){
  if(access.role!=='owner')return res.status(403).json({error:'Solo el propietario principal de la plataforma puede renovar el código.'});
  const [updated]=await sql`update rental_businesses set access_code=lpad((floor(random()*1000000))::int::text,6,'0'),updated_at=now()
   where id=${businessId} and organization_id=${user.organization_id} returning id,name,access_code`;
  return res.json({business:updated,message:'Código de acceso renovado.'});
 }
 if(action==='set_member_role'){
  if(access.role!=='owner')return res.status(403).json({error:'Solo el propietario principal de la plataforma puede nombrar administradores de empresa.'});
  const targetId=clean(body.user_id),role=clean(body.role);
  if(!['admin','worker'].includes(role))return res.status(400).json({error:'Rol de empresa no válido.'});
  const [target]=await sql`select u.id,u.role from users u join rental_business_members m on m.user_id=u.id where u.id=${targetId} and m.rental_business_id=${businessId} and m.active=true and u.active=true`;
  if(!target||target.role==='owner')return res.status(404).json({error:'No se encontró un trabajador válido para este cambio.'});
  const [member]=await sql`insert into rental_business_members(rental_business_id,organization_id,user_id,role)
   values(${businessId},${access.business.organization_id},${targetId},${role})
   on conflict(rental_business_id,user_id) do update set role=excluded.role,active=true
   returning user_id,role,active`;
  const queue=role==='worker'?await dispatchPendingRentalAssignments(sql,{businessId,limit:20,preferredWorkerId:targetId}):{assigned:[]};
  if(queue.assigned.length)try{await dispatchRentalNotificationOutbox(sql,{limit:40})}catch(error){console.error('role-change queue notification dispatch:',error)}
  return res.json({member,assigned_order:queue.assigned[0]?.order_id||null,message:role==='admin'?'Ahora administra esta empresa, sin convertirse en propietario de la plataforma.':'El acceso quedó configurado como trabajador.'});
 }
 if(action==='remove_member'){
  if(!access.canManage)return res.status(403).json({error:'No tienes permisos para retirar integrantes de esta empresa.'});
  const targetId=clean(body.user_id);
  const [target]=await sql`select u.id,u.role from users u join rental_business_members m on m.user_id=u.id
   where u.id=${targetId} and m.rental_business_id=${businessId} and m.active=true`;
  if(!target||target.role==='owner')return res.status(403).json({error:'No puedes retirar al propietario principal.'});
  if(target.role==='admin'&&access.role!=='owner')return res.status(403).json({error:'Un administrador de empresa no puede retirar a otro administrador. Solicita al propietario principal que lo haga.'});
  await sql`update rental_business_members set active=false where rental_business_id=${businessId} and user_id=${targetId}`;
  return res.json({message:'Acceso retirado de esta empresa. La cuenta y sus otros vínculos permanecen intactos.'});
 }
 return res.status(400).json({error:'Acción no reconocida.'});
});
