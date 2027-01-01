import { ensureSchema } from '../_lib/schema.js';
import { db } from '../_lib/db.js';
import { handler, requireUser, admin } from '../_lib/auth.js';
import {requirePlatformSuperAdmin} from '../_lib/platform-access.js';

const MAX_BYTES=2*1024*1024;
export default handler(async(req,res)=>{
 await ensureSchema();
 const me=await requireUser(req),sql=db();
 const userId=typeof req.query.user_id==='string'?req.query.user_id:me.id;
 if(userId!==me.id) await requirePlatformSuperAdmin(me);
 const [target]=await sql`select id,organization_id from users where id=${userId} and organization_id=${me.organization_id}`;
 if(!target)return res.status(404).json({error:'Usuario no encontrado o inactivo.'});
 if(req.method==='GET'){
  const [row]=await sql`select profile_image_data,profile_image_type from users where id=${userId}`;
  if(!row?.profile_image_data)return res.status(404).end();
  res.setHeader('Content-Type',row.profile_image_type);res.setHeader('Cache-Control','private, no-store, max-age=0');res.setHeader('X-Content-Type-Options','nosniff');
  return res.status(200).send(Buffer.from(row.profile_image_data));
 }
 if(req.method==='DELETE'){
  await sql`update users set profile_image_data=null,profile_image_type=null,profile_image_updated_at=null where id=${userId} and organization_id=${me.organization_id}`;
  await sql`insert into user_activity(organization_id,user_id,actor_id,event_type,details) values(${me.organization_id},${userId},${me.id},'profile_photo_removed',${sql.json({})})`;
  return res.json({ok:true});
 }
 if(req.method!=='POST'){res.setHeader('Allow','GET, POST, DELETE');return res.status(405).json({error:'Método no permitido.'})}
 const dataUrl=req.body?.data_url;
 const match=typeof dataUrl==='string'?dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/):null;
 if(!match)return res.status(400).json({error:'Formato de imagen no válido. Usa JPG, PNG o WebP.'});
 const bytes=Buffer.from(match[2],'base64');
 if(!bytes.length||bytes.length>MAX_BYTES)return res.status(413).json({error:'La fotografía debe pesar como máximo 2 MB después de comprimirla.'});
 const signatureOk=match[1]==='image/jpeg'?bytes[0]===0xff&&bytes[1]===0xd8:match[1]==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
 if(!signatureOk)return res.status(400).json({error:'El contenido del archivo no coincide con su formato.'});
 await sql.begin(async tx=>{
  await tx`update users set profile_image_data=${bytes},profile_image_type=${match[1]},profile_image_updated_at=now() where id=${userId} and organization_id=${me.organization_id}`;
  await tx`insert into user_activity(organization_id,user_id,actor_id,event_type,details) values(${me.organization_id},${userId},${me.id},'profile_photo_updated',${tx.json({content_type:match[1],size:bytes.length})})`;
 });
 const [updated]=await sql`select to_char(profile_image_updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as profile_image_updated_at from users where id=${userId}`;
 return res.json({ok:true,profile_image_updated_at:updated.profile_image_updated_at});
});