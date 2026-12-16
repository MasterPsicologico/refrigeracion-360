import {db} from '../_lib/db.js';
import {ensureSchema} from '../_lib/schema.js';
import {ensureRentalSchema} from '../_lib/rental-schema.js';
import {handler,requireUser} from '../_lib/auth.js';
import {cleanText} from '../_lib/rental-domain.js';
import {rentalBusinessAccess} from '../_lib/rental-access.js';
export default handler(async(req,res)=>{
 if(req.method!=='PATCH'){res.setHeader('Allow','PATCH');return res.status(405).json({error:'Método no permitido.'})}
 await ensureSchema();await ensureRentalSchema();
 const user=await requireUser(req),b=req.body||{},id=cleanText(b.id,64),status=cleanText(b.status,30);
 const access=await rentalBusinessAccess(user,String(req.query?.business_id||b.business_id||''));
 if(!access.canManage)return res.status(403).json({error:'Solo el administrador de esta empresa puede cambiar el inventario.'});
 if(!/^[0-9a-f-]{36}$/i.test(id)||!['available','maintenance','inactive'].includes(status))return res.status(400).json({error:'Equipo o estado no válido.'});
 const sql=db();
 const machine=await sql.begin(async tx=>{
  const [current]=await tx`select * from rental_machines where id=${id} and organization_id=${access.business.organization_id} and rental_business_id=${access.business.id} for update`;
  if(!current||['assigned','rented'].includes(current.status))throw Object.assign(new Error('No se encontró el equipo en esta empresa o está asignado/alquilado.'),{status:409});
  const [updated]=await tx`update rental_machines set status=${status},last_maintenance_at=case when ${status}='maintenance' then current_date else last_maintenance_at end,updated_at=now()
   where id=${id} and rental_business_id=${access.business.id} returning *`;
  await tx`insert into rental_machine_events(organization_id,rental_business_id,machine_id,actor_id,event_type,from_status,to_status)
   values(${access.business.organization_id},${access.business.id},${id},${user.id},'manual_status_change',${current.status},${status})`;
  return updated;
 });
 return res.status(200).json({machine});
});
