import { ensureSchema } from '../_lib/schema.js';
import { db } from '../_lib/db.js';
import { handler, requireUser, admin, only, requirePermission } from '../_lib/auth.js';
import {requirePlatformSuperAdmin} from '../_lib/platform-access.js';

const levels=['basic','intermediate','advanced','expert'];
const validText=(v,max=500)=>typeof v==='string'&&v.trim().length<=max;
export default handler(async(req,res)=>{
 await ensureSchema();
 const me=await requireUser(req),sql=db();
 if(req.method==='GET'){
  if(req.query.catalog==='1'){
   if(me.role!=='technician')await requirePlatformSuperAdmin(me);
   const skills=await sql`select id,code,category,name,description,min_level from technician_skill_catalog where active=true order by category,name`;
   return res.json({skills});
  }
  const requested=typeof req.query.user_id==='string'?req.query.user_id:me.id;
  if(requested!==me.id) await requirePlatformSuperAdmin(me);
  const [target]=await sql`select id,full_name,role,active from users where id=${requested} and organization_id=${me.organization_id} and role='technician'`;
  if(!target)return res.status(404).json({error:'Técnico aliado no encontrado.'});
  const [profile]=await sql`select * from technician_profiles where user_id=${requested} and organization_id=${me.organization_id}`;
  const skills=await sql`
   select ts.id,ts.skill_id,sc.code,sc.category,sc.name,sc.description,ts.declared_level,ts.years_experience,
    ts.verification_status,ts.evidence_url,ts.verification_notes,ts.verified_at,ts.created_at
   from technician_skills ts join technician_skill_catalog sc on sc.id=ts.skill_id
   where ts.organization_id=${me.organization_id} and ts.user_id=${requested}
   order by sc.category,sc.name
  `;
  const certifications=await sql`select id,name,issuer,issued_on,expires_on,evidence_url,verification_status,verified_at from technician_certifications where organization_id=${me.organization_id} and user_id=${requested} order by created_at desc`;
  const coverage_zones=await sql`select id,city,department,active from technician_coverage_zones where organization_id=${me.organization_id} and user_id=${requested} order by department,city`;
  const [performance]=await sql`
   select count(*) filter(where o.status in ('Terminado','Pagado'))::int as completed_orders,
    count(*) filter(where o.status not in ('Terminado','Pagado','Cancelado'))::int as active_orders,
    coalesce(round(avg(r.rating)::numeric,2),0) as average_rating,
    count(r.id)::int as review_count,
    coalesce(round(avg(r.quality)::numeric,2),0) as quality_score,
    coalesce(round(avg(r.punctuality)::numeric,2),0) as punctuality_score
   from service_orders o left join technician_service_reviews r on r.order_id=o.id
   where o.organization_id=${me.organization_id} and o.assigned_to=${requested}
  `;
  return res.json({user:target,profile:profile||{relationship_type:'ally',city:'',department:'',service_radius_km:25,public_bio:'',onboarding_status:'incomplete',profile_visible:false,availability_status:'available',max_active_orders:3},skills,certifications,coverage_zones,performance});
 }
 if(req.method==='POST'){
  if(me.role!=='technician')await requirePlatformSuperAdmin(me);
  const body=req.body||{},action=body.action;
  if(action==='profile'){
   if(me.role!=='technician') await requirePermission(me,'allies.manage');
   const userId=me.role==='technician'?me.id:(body.user_id||'');
   if(!userId)return res.status(400).json({error:'Falta el técnico.'});
   const [target]=await sql`select id from users where id=${userId} and organization_id=${me.organization_id} and role='technician'`;
   if(!target)return res.status(404).json({error:'Técnico no encontrado.'});
   const {city='',department='',public_bio='',service_radius_km=25,relationship_type='ally',availability_status='available',max_active_orders=3}=body;
   if(!validText(city,100)||!validText(department,100)||!validText(public_bio,1000)||!Number.isInteger(Number(service_radius_km))||Number(service_radius_km)<1||Number(service_radius_km)>500||!['ally','employee'].includes(relationship_type)||!['available','busy','unavailable'].includes(availability_status)||!Number.isInteger(Number(max_active_orders))||Number(max_active_orders)<1||Number(max_active_orders)>20)return res.status(400).json({error:'Revisa los datos del perfil.'});
   await sql`
    insert into technician_profiles(user_id,organization_id,city,department,public_bio,service_radius_km,relationship_type,availability_status,max_active_orders,updated_at)
    values(${userId},${me.organization_id},${city.trim()},${department.trim()},${public_bio.trim()},${Number(service_radius_km)},${relationship_type},${availability_status},${Number(max_active_orders)},now())
    on conflict(user_id) do update set city=excluded.city,department=excluded.department,public_bio=excluded.public_bio,service_radius_km=excluded.service_radius_km,availability_status=excluded.availability_status,max_active_orders=excluded.max_active_orders,relationship_type=case when ${me.role==='owner'||me.role==='admin'} then excluded.relationship_type else technician_profiles.relationship_type end,updated_at=now()
   `;
   return res.json({ok:true});
  }
  if(action==='add_coverage_zone'||action==='remove_coverage_zone'){
   if(me.role!=='technician') await requirePermission(me,'allies.manage');
   const userId=me.role==='technician'?me.id:(body.user_id||'');
   if(!userId)return res.status(400).json({error:'Falta el técnico.'});
   const [target]=await sql`select id from users where id=${userId} and organization_id=${me.organization_id} and role='technician'`;
   if(!target)return res.status(404).json({error:'Técnico no encontrado.'});
   const city=typeof body.city==='string'?body.city.trim().slice(0,100):'';
   const department=typeof body.department==='string'?body.department.trim().slice(0,100):'';
   if(!city)return res.status(400).json({error:'Indica la ciudad o municipio de cobertura.'});
   if(action==='add_coverage_zone')await sql`insert into technician_coverage_zones(organization_id,user_id,city,department) values(${me.organization_id},${userId},${city},${department}) on conflict(organization_id,user_id,city,department) do update set active=true`;
   else await sql`delete from technician_coverage_zones where organization_id=${me.organization_id} and user_id=${userId} and city=${city} and department=${department}`;
   return res.json({ok:true});
  }
  if(action==='submit_review'){
   if(me.role!=='technician') await requirePermission(me,'allies.manage');
   const userId=me.role==='technician'?me.id:(body.user_id||'');
   const [ready]=await sql`select p.user_id from technician_profiles p where p.user_id=${userId} and p.organization_id=${me.organization_id} and length(trim(coalesce(p.city,'')))>0 and length(trim(coalesce(p.department,'')))>0 and exists(select 1 from technician_skills s where s.user_id=p.user_id and s.organization_id=p.organization_id)`;
   if(!ready)return res.status(409).json({error:'Completa ciudad, departamento y registra al menos una habilidad antes de enviar tu perfil.'});
   await sql`update technician_profiles set onboarding_status='pending_review',profile_visible=false,updated_at=now() where user_id=${userId} and organization_id=${me.organization_id}`;
   return res.json({ok:true});
  }
  if(action==='declare_skill'){
   if(me.role!=='technician') await requirePermission(me,'allies.manage');
   const userId=me.role==='technician'?me.id:(body.user_id||'');
   const {skill_code,declared_level='basic',years_experience=0,evidence_url=''}=body;
   if(!userId||!levels.includes(declared_level)||!Number.isFinite(Number(years_experience))||Number(years_experience)<0||Number(years_experience)>60||!validText(evidence_url,1000))return res.status(400).json({error:'Datos de habilidad inválidos.'});
   const [target]=await sql`select id from users where id=${userId} and organization_id=${me.organization_id} and role='technician'`;
   const [skill]=await sql`select id from technician_skill_catalog where code=${skill_code} and active=true`;
   if(!target||!skill)return res.status(400).json({error:'Técnico o habilidad no encontrados.'});
   await sql`
    insert into technician_skills(organization_id,user_id,skill_id,declared_level,years_experience,evidence_url,verification_status)
    values(${me.organization_id},${userId},${skill.id},${declared_level},${Number(years_experience)},${evidence_url.trim()||null},'declared')
    on conflict(organization_id,user_id,skill_id) do update set declared_level=excluded.declared_level,years_experience=excluded.years_experience,evidence_url=excluded.evidence_url,verification_status=case when technician_skills.verification_status='verified' then 'verified' else 'declared' end,updated_at=now()
   `;
   return res.status(201).json({ok:true});
  }
  if(action==='add_certification'){
   if(me.role!=='technician') await requirePermission(me,'allies.manage');
   const userId=me.role==='technician'?me.id:(body.user_id||'');
   if(!userId||!validText(body.name,160)||!body.name.trim()||!validText(body.issuer||'',160)||!validText(body.evidence_url||'',1000))return res.status(400).json({error:'Datos de certificación inválidos.'});
   const [target]=await sql`select id from users where id=${userId} and organization_id=${me.organization_id} and role='technician'`;
   if(!target)return res.status(404).json({error:'Técnico no encontrado.'});
   await sql`insert into technician_certifications(organization_id,user_id,name,issuer,issued_on,expires_on,evidence_url) values(${me.organization_id},${userId},${body.name.trim()},${(body.issuer||'').trim()},${body.issued_on||null},${body.expires_on||null},${(body.evidence_url||'').trim()||null})`;
   return res.status(201).json({ok:true});
  }
  return res.status(400).json({error:'Acción no reconocida.'});
 }
 if(req.method==='PATCH'){
  await requirePermission(me,'allies.manage');
  const body=req.body||{};
  if(body.action==='profile_status'){
   if(!body.user_id||!['approved','pending_review','suspended'].includes(body.status))return res.status(400).json({error:'Estado de perfil inválido.'});
   const [row]=await sql`update technician_profiles set onboarding_status=${body.status},profile_visible=${body.status==='approved'&&body.profile_visible===true},updated_at=now() where user_id=${body.user_id} and organization_id=${me.organization_id} returning user_id`;
   if(!row)return res.status(404).json({error:'Perfil profesional no encontrado.'});
   return res.json({ok:true});
  }
  if(body.action==='verify_skill'){
   if(!['verified','rejected','pending'].includes(body.status)||!body.skill_id||!body.user_id)return res.status(400).json({error:'Datos de verificación inválidos.'});
   const [row]=await sql`
    update technician_skills set verification_status=${body.status},verification_notes=${validText(body.notes||'',1000)?(body.notes||'').trim():''},verified_by=${body.status==='verified'?me.id:null},verified_at=${body.status==='verified'?new Date():null},updated_at=now()
    where id=${body.skill_id} and user_id=${body.user_id} and organization_id=${me.organization_id}
    returning id
   `;
   if(!row)return res.status(404).json({error:'Habilidad no encontrada.'});
   return res.json({ok:true});
  }
  if(body.action==='verify_certification'){
   const [row]=await sql`update technician_certifications set verification_status=${body.status},verified_by=${body.status==='verified'?me.id:null},verified_at=${body.status==='verified'?new Date():null} where id=${body.certification_id} and user_id=${body.user_id} and organization_id=${me.organization_id} and ${['verified','rejected','pending'].includes(body.status)} returning id`;
   if(!row)return res.status(404).json({error:'Certificación no encontrada o estado inválido.'});
   return res.json({ok:true});
  }
  return res.status(400).json({error:'Acción no reconocida.'});
 }
 res.setHeader('Allow','GET, POST, PATCH');return res.status(405).json({error:'Método no permitido.'});
});
