import {db} from '../_lib/db.js';
import {ensureSchema} from '../_lib/schema.js';
import {ensureRentalSchema} from '../_lib/rental-schema.js';
import {handler,requireUser,only} from '../_lib/auth.js';
import {rentalBusinessAccess} from '../_lib/rental-access.js';
export default handler(async(req,res)=>{
 if(!['GET','PATCH'].includes(req.method)){res.setHeader('Allow','GET, PATCH');return res.status(405).json({error:'Método no permitido.'})}
 await ensureSchema();await ensureRentalSchema();
 const user=await requireUser(req),sql=db(),businessId=String(req.query?.business_id||req.body?.business_id||'');
 const access=await rentalBusinessAccess(user,businessId);
 if(req.method==='GET'){
  const [settings]=await sql`select * from rental_settings where organization_id=${access.business.organization_id} and rental_business_id=${access.business.id}`;
  return res.status(200).json({settings});
 }
 if(!access.canManage)return res.status(403).json({error:'Solo el administrador de esta empresa puede modificar sus tarifas.'});
 const b=req.body||{},hourly=Number(b.hourly_rate),minimum=Number(b.minimum_hours),delivery=Number(b.delivery_fee),halfDay=Number(b.half_day_rate),fullDay=Number(b.full_day_rate),commission=Number(b.worker_commission_percent);
 if(!Number.isFinite(hourly)||hourly<1||hourly>1000000||!Number.isInteger(minimum)||minimum<1||minimum>720||!Number.isFinite(delivery)||delivery<0||delivery>100000000||!Number.isFinite(halfDay)||halfDay<1||halfDay>100000000||!Number.isFinite(fullDay)||fullDay<1||fullDay>100000000||!Number.isFinite(commission)||commission<0||commission>100)return res.status(400).json({error:'Revisa las tarifas, la duración mínima y el porcentaje del trabajador. El porcentaje debe estar entre 0 y 100.'});
 const [settings]=await sql`update rental_settings set hourly_rate=${hourly},minimum_hours=${minimum},delivery_fee=${delivery},half_day_rate=${halfDay},full_day_rate=${fullDay},worker_commission_percent=${commission},updated_at=now()
  where organization_id=${access.business.organization_id} and rental_business_id=${access.business.id} returning *`;
 return res.status(200).json({settings});
});
