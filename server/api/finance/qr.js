import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, only } from '../_lib/auth.js';
export default handler(async(req,res)=>{
 if(!only(req,res,'GET'))return;
 await ensureSchema();
 const me=await requireUser(req);
 if(me.role!=='technician'&&!['owner','admin'].includes(me.role))return res.status(403).end();
 const target=me.role==='technician'?me.id:(typeof req.query.user_id==='string'?req.query.user_id:'');
 if(!target)return res.status(400).end();
 const [row]=await db()`select qr_image_data,qr_image_type from technician_payment_profiles where organization_id=${me.organization_id} and user_id=${target}`;
 if(!row?.qr_image_data)return res.status(404).end();
 res.setHeader('Content-Type',row.qr_image_type);res.setHeader('Cache-Control','private, max-age=60');res.setHeader('X-Content-Type-Options','nosniff');
 return res.status(200).send(Buffer.from(row.qr_image_data));
});
