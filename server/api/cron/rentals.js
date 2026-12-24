import {db} from '../_lib/db.js';
import {ensureSchema} from '../_lib/schema.js';
import {ensureRentalSchema} from '../_lib/rental-schema.js';
import {expireStaleRentalAssignments} from '../_lib/rental-assignment-service.js';
import {dispatchRentalNotificationOutbox} from '../_lib/rental-notification-service.js';

export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'&&req.method!=='POST')return res.status(405).json({error:'Método no permitido.'});
 const secret=process.env.CRON_SECRET;
 const supplied=String(req.headers.authorization||'').replace(/^Bearer\\s+/i,'')||String(req.query?.secret||'');
 if(!secret||supplied.length!==secret.length||!Buffer.from(supplied).equals(Buffer.from(secret)))return res.status(401).json({error:'Credencial de automatización inválida.'});
 try{
  await ensureSchema();
  await ensureRentalSchema();
  const sql=db();
  const result=await expireStaleRentalAssignments(sql,{limit:200});
  if(result.expired)await dispatchRentalNotificationOutbox(sql,{limit:200});
  return res.status(200).json({ok:true,...result,ranAt:new Date().toISOString()});
 }catch(error){
  console.error('rental assignment expiry:',error);
  return res.status(500).json({ok:false,error:error.message||'No se pudieron vencer las asignaciones.'});
 }
}
