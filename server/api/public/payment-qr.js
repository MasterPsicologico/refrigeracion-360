import { createHash } from 'node:crypto';
import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, only } from '../_lib/auth.js';
const hash=v=>createHash('sha256').update(v).digest('hex');
export default handler(async(req,res)=>{
 if(!only(req,res,'GET'))return;
 await ensureSchema();
 const token=typeof req.query.token==='string'?req.query.token:'';
 if(token.length<30||token.length>100)return res.status(400).end();
 const [row]=await db()`
  select p.qr_image_data,p.qr_image_type from service_orders o
  join technician_payment_profiles p on p.user_id=o.assigned_to and p.organization_id=o.organization_id
  where o.tracking_token_hash=${hash(token)} and o.status in ('Asignado','Aceptado','En camino','En proceso','Terminado','Pagado')
 `;
 if(!row?.qr_image_data)return res.status(404).end();
 res.setHeader('Content-Type',row.qr_image_type);res.setHeader('Cache-Control','private, max-age=60');res.setHeader('X-Content-Type-Options','nosniff');
 return res.status(200).send(Buffer.from(row.qr_image_data));
});
