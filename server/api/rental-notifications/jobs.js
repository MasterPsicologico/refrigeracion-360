import {db} from '../_lib/db.js';
import {ensureSchema} from '../_lib/schema.js';
import {ensureRentalSchema} from '../_lib/rental-schema.js';
import {processRentalPickupReminder} from '../_lib/rental-jobs.js';
import {dispatchRentalNotificationOutbox} from '../_lib/rental-notification-service.js';

export default async function(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({error:'Método no permitido.'});
 const secret=process.env.RENTAL_JOBS_SECRET;
 const supplied=String(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
 if(!secret||supplied.length!==secret.length||!Buffer.from(supplied).equals(Buffer.from(secret)))return res.status(401).json({error:'Firma de tarea programada inválida.'});
 try{
  await ensureSchema();await ensureRentalSchema();
  const result=await processRentalPickupReminder(String(req.body?.job_id||''));
  const delivery=await dispatchRentalNotificationOutbox(db(),{limit:40});
  return res.status(200).json({ok:true,...result,delivery});
 }catch(error){console.error('rental scheduled notification:',error);return res.status(500).json({ok:false,error:error.message||'No se pudo procesar el recordatorio.'})}
}
