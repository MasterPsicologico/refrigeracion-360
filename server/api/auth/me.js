import { ensureSchema } from '../_lib/schema.js';
import { db } from '../_lib/db.js';
import { handler, requireUser, only } from '../_lib/auth.js';
import { isPlatformSuperAdmin } from '../_lib/platform-access.js';

export default handler(async(req,res)=>{
  await ensureSchema();
  const user=await requireUser(req);
  const sql=db();
  if(req.method==='GET') return res.json({user:{...user,is_platform_super_admin:await isPlatformSuperAdmin(user)}});
  if(!only(req,res,'PATCH')) return;
  const body=req.body||{};
  const hasName=Object.prototype.hasOwnProperty.call(body,'full_name');
  const hasBirth=Object.prototype.hasOwnProperty.call(body,'date_of_birth');
  const validDate=value=>value===null||value===''||(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value+'T00:00:00Z')));
  if(!hasName&&!hasBirth) return res.status(400).json({error:'No hay cambios para guardar.'});
  if(hasName&&(typeof body.full_name!=='string'||!body.full_name.trim()||body.full_name.trim().length>120)) return res.status(400).json({error:'El nombre debe tener entre 1 y 120 caracteres.'});
  if(hasBirth&&!validDate(body.date_of_birth)) return res.status(400).json({error:'La fecha de nacimiento no es válida.'});
  await sql`
    update users set
      full_name=case when ${hasName} then ${hasName?body.full_name.trim():null} else full_name end,
      date_of_birth=case when ${hasBirth} then ${hasBirth?body.date_of_birth||null:null} else date_of_birth end
    where id=${user.id} and organization_id=${user.organization_id}
  `;
  await sql`insert into user_activity(organization_id,user_id,actor_id,event_type,details)
    values(${user.organization_id},${user.id},${user.id},'profile_updated',${sql.json({fields:[...(hasName?['full_name']:[]),...(hasBirth?['date_of_birth']:[])]})})`;
  const [updated]=await sql`select id,username,full_name,role,organization_id,active,created_at,to_char(date_of_birth,'YYYY-MM-DD') as date_of_birth,to_char(employment_start_date,'YYYY-MM-DD') as employment_start_date,profile_image_updated_at from users where id=${user.id}`;
  return res.json({user:{...updated,is_platform_super_admin:await isPlatformSuperAdmin(updated)},message:'Perfil actualizado correctamente.'});
});
