import { createHash } from 'node:crypto';
import { ensureSchema } from '../_lib/schema.js';
import { db } from '../_lib/db.js';
import { handler, only } from '../_lib/auth.js';
const hash=value=>createHash('sha256').update(value).digest('hex');
export default handler(async(req,res)=>{
 if(!only(req,res,'POST'))return;
 await ensureSchema();
 const body=req.body||{},token=typeof body.token==='string'?body.token:'';
 if(token.length<30||token.length>100)return res.status(400).json({error:'Enlace de seguimiento inválido.'});
 const score=v=>Number.isInteger(Number(v))&&Number(v)>=1&&Number(v)<=5;
 if(!score(body.rating)||!score(body.quality)||!score(body.punctuality)||!score(body.communication)||typeof(body.comment||'')!=='string'||(body.comment||'').length>1000)return res.status(400).json({error:'La evaluación debe contener calificaciones de 1 a 5.'});
 const sql=db();
 const [order]=await sql`select id,organization_id,assigned_to,status from service_orders where tracking_token_hash=${hash(token)} limit 1`;
 if(!order)return res.status(404).json({error:'No encontramos el servicio asociado a este enlace.'});
 if(!order.assigned_to||!['Terminado','Pagado'].includes(order.status))return res.status(409).json({error:'Podrás evaluar el servicio cuando haya sido completado.'});
 try{
  await sql`insert into technician_service_reviews(organization_id,order_id,technician_id,rating,quality,punctuality,communication,comment) values(${order.organization_id},${order.id},${order.assigned_to},${Number(body.rating)},${Number(body.quality)},${Number(body.punctuality)},${Number(body.communication)},${(body.comment||'').trim()||null})`;
 }catch(e){if(e.code==='23505')return res.status(409).json({error:'Este servicio ya fue calificado.'});throw e;}
 return res.status(201).json({ok:true,message:'Evaluación registrada.'});
});
