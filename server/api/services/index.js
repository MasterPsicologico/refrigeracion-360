import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, only } from '../_lib/auth.js';

const clean=(value,max=500)=>typeof value==='string'?value.trim().slice(0,max):'';
const slugOk=value=>/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

export default handler(async(req,res)=>{
 await ensureSchema();
 const sql=db();
 if(req.method==='GET'){
  let user=null;
  try{user=await requireUser(req)}catch{}
  if(user&&['owner','admin'].includes(user.role)){
   const services=await sql`select * from service_catalog where organization_id=${user.organization_id} order by sort_order,name`;
   return res.status(200).json({services,management:true});
  }
  const [org]=await sql`select id from organizations order by created_at asc limit 1`;
  if(!org)return res.status(200).json({services:[]});
  const services=await sql`select id,slug,name,short_name,description,equipment,service_type,icon,color,active,landing_enabled,whatsapp_enabled,sort_order from service_catalog where organization_id=${org.id} and active=true and archived=false and landing_enabled=true order by sort_order,name`;
  return res.status(200).json({services});
 }
 const user=await requireUser(req);if(user.role!=='owner')throw Object.assign(new Error('Solo el propietario principal puede administrar el catálogo.'),{status:403});
 if(req.method==='POST'){
  const b=req.body||{},slug=clean(b.slug,80),name=clean(b.name,120),short=clean(b.short_name,60);
  if(!slugOk(slug)||name.length<3||short.length<2)return res.status(400).json({error:'Indica un nombre y un identificador URL válido (minúsculas y guiones).'});
  const color=clean(b.color,7)||'#0f766e';if(!/^#[0-9a-fA-F]{6}$/.test(color))return res.status(400).json({error:'El color debe ser hexadecimal, por ejemplo #0f766e.'});
  const [service]=await sql`insert into service_catalog(organization_id,slug,name,short_name,description,equipment,service_type,icon,color,active,landing_enabled,whatsapp_enabled,sort_order) values(${user.organization_id},${slug},${name},${short},${clean(b.description,700)},${clean(b.equipment,120)||'Equipo'},${clean(b.service_type,80)||'Reparación'},${clean(b.icon,40)||'wrench'},${color},${b.active!==false},${b.landing_enabled!==false},${b.whatsapp_enabled!==false},${Number.isFinite(Number(b.sort_order))?Number(b.sort_order):100}) returning *`;
  return res.status(201).json({service});
 }
 if(req.method==='PATCH'){
  const b=req.body||{},id=clean(b.id,64);if(!id)return res.status(400).json({error:'Falta el identificador del servicio.'});
  const [service]=await sql`update service_catalog set name=${clean(b.name,120)},short_name=${clean(b.short_name,60)},description=${clean(b.description,700)},equipment=${clean(b.equipment,120)},service_type=${clean(b.service_type,80)},icon=${clean(b.icon,40)},color=${clean(b.color,7)},active=${b.active===true},landing_enabled=${b.landing_enabled===true},whatsapp_enabled=${b.whatsapp_enabled===true},sort_order=${Number(b.sort_order)||100},archived=false,updated_at=now() where id=${id} and organization_id=${user.organization_id} returning *`;
  if(!service)return res.status(404).json({error:'Servicio no encontrado.'});
  return res.status(200).json({service});
 }
 if(req.method==='DELETE'){
  const id=clean(req.query?.id,64);if(!id)return res.status(400).json({error:'Falta el identificador del servicio.'});
  const [service]=await sql`update service_catalog set active=false,landing_enabled=false,whatsapp_enabled=false,archived=true,updated_at=now() where id=${id} and organization_id=${user.organization_id} returning id,slug,name,archived`;
  if(!service)return res.status(404).json({error:'Servicio no encontrado.'});
  return res.status(200).json({service,message:'Servicio archivado. El historial de órdenes se conserva.'});
 }
 res.setHeader('Allow','GET, POST, PATCH, DELETE');return res.status(405).json({error:'Método no permitido.'});
});
