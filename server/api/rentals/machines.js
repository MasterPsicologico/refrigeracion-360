import {db} from '../_lib/db.js';
import {ensureSchema} from '../_lib/schema.js';
import {ensureRentalSchema} from '../_lib/rental-schema.js';
import {handler,requireUser} from '../_lib/auth.js';
import {cleanText} from '../_lib/rental-domain.js';
import {rentalBusinessAccess} from '../_lib/rental-access.js';

const validId=value=>/^[0-9a-f-]{36}$/i.test(value);
export default handler(async(req,res)=>{
 if(!['PATCH','DELETE'].includes(req.method)){res.setHeader('Allow','PATCH, DELETE');return res.status(405).json({error:'Método no permitido.'})}
 await ensureSchema();await ensureRentalSchema();
 const user=await requireUser(req),body=req.body||{},id=cleanText(body.id||req.query?.id,64);
 const access=await rentalBusinessAccess(user,String(req.query?.business_id||body.business_id||''));
 if(!access.canManage)return res.status(403).json({error:'Solo el administrador de esta empresa puede gestionar su inventario.'});
 if(!validId(id))return res.status(400).json({error:'Identificador de equipo no válido.'});
 const sql=db();
 const result=await sql.begin(async tx=>{
  const [current]=await tx`select * from rental_machines
   where id=${id} and organization_id=${access.business.organization_id}
   and rental_business_id=${access.business.id} and archived_at is null for update`;
  if(!current)throw Object.assign(new Error('No se encontró el equipo en el inventario activo de esta empresa.'),{status:404});
  const [activeOrder]=await tx`select id,status from rental_orders
   where machine_id=${id} and rental_business_id=${access.business.id}
   and archived_at is null
   and status in ('received','confirmed','washer_assigned','preparing','worker_en_route','worker_arrived','delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived')
   limit 1 for update`;
  const action=cleanText(body.action,30);
  if(req.method==='DELETE'||action==='archive'){
   if(activeOrder)throw Object.assign(new Error('No puedes retirar esta lavadora porque tiene un alquiler activo. Finaliza o cancela el alquiler primero.'),{status:409});
   await tx`update rental_machines set archived_at=now(),status='inactive',updated_at=now()
    where id=${id} and rental_business_id=${access.business.id}`;
   await tx`insert into rental_machine_events(organization_id,rental_business_id,machine_id,actor_id,event_type,from_status,to_status,details)
    values(${access.business.organization_id},${access.business.id},${id},${user.id},'machine_archived',${current.status},'inactive',${sql.json({asset_code:current.asset_code,reason:cleanText(body.reason,240)||'Retiro del inventario'})})`;
   return {archived:true,id};
  }
  if(action==='update'){
   if(['assigned','rented'].includes(current.status))throw Object.assign(new Error('No puedes editar los datos de un equipo asignado o alquilado.'),{status:409});
   const code=cleanText(body.asset_code,40).toUpperCase();
   if(!/^[A-Z0-9-]{2,40}$/.test(code))throw Object.assign(new Error('El código debe tener entre 2 y 40 caracteres y usar letras, números o guiones.'),{status:400});
   const [duplicate]=await tx`select id from rental_machines where rental_business_id=${access.business.id} and asset_code=${code} and id<>${id} and archived_at is null limit 1`;
   if(duplicate)throw Object.assign(new Error('Ya existe otro equipo activo con ese código en esta empresa.'),{status:409});
   const [updated]=await tx`update rental_machines set asset_code=${code},brand=${cleanText(body.brand,80)},
    model=${cleanText(body.model,80)},serial_number=${cleanText(body.serial_number,100)||null},
    location=${cleanText(body.location,160)},notes=${cleanText(body.notes,1000)},
    next_maintenance_at=${cleanText(body.next_maintenance_at,10)||null}::date,updated_at=now()
    where id=${id} and rental_business_id=${access.business.id} returning *`;
   await tx`insert into rental_machine_events(organization_id,rental_business_id,machine_id,actor_id,event_type,from_status,to_status,details)
    values(${access.business.organization_id},${access.business.id},${id},${user.id},'machine_updated',${current.status},${updated.status},
    ${sql.json({asset_code:updated.asset_code,brand:updated.brand,model:updated.model,location:updated.location})})`;
   return {machine:updated};
  }
  const status=cleanText(body.status,30);
  if(!['available','maintenance','inactive'].includes(status))throw Object.assign(new Error('Estado de equipo no válido.'),{status:400});
  if(activeOrder)throw Object.assign(new Error('No puedes cambiar el estado mientras la lavadora tenga un alquiler activo.'),{status:409});
  const [updated]=await tx`update rental_machines set status=${status},
   last_maintenance_at=case when ${status}='maintenance' then current_date else last_maintenance_at end,
   updated_at=now() where id=${id} and rental_business_id=${access.business.id} returning *`;
  await tx`insert into rental_machine_events(organization_id,rental_business_id,machine_id,actor_id,event_type,from_status,to_status)
   values(${access.business.organization_id},${access.business.id},${id},${user.id},'manual_status_change',${current.status},${status})`;
  return {machine:updated};
 });
 return res.status(200).json(result);
});
