import { ensureSchema } from '../_lib/schema.js';
import { db } from '../_lib/db.js';
import { handler, requireUser, requirePermission } from '../_lib/auth.js';
import {requirePlatformSuperAdmin} from '../_lib/platform-access.js';

const serviceRules = {
 'alquiler-lavadoras': { required:['washer_diagnostics'], bonus:['washer_mechanical','preventive_maintenance'] },
 'reparacion-lavadoras': { required:['washer_diagnostics'], bonus:['washer_mechanical','washer_electronics','electrical_safety'] },
 'reparacion-neveras': { required:['refrigeration_diagnostics'], bonus:['no_frost_systems','compressor_replacement','refrigerant_handling'] },
 'aires-acondicionados': { required:['ac_diagnostics'], bonus:['ac_installation','ac_maintenance','inverter_electronics','electrical_safety'] },
 'refrigeracion-comercial': { required:['commercial_refrigeration'], bonus:['cold_rooms','ice_machines','refrigerant_handling','brazing_and_leak_repair'] },
 'mantenimiento-empresarial': { required:['preventive_maintenance'], bonus:['commercial_refrigeration','ac_maintenance','cold_rooms'] }
};
const keywordRules=[
 {match:/lavadora|lavado|secadora/i,required:['washer_diagnostics'],bonus:['washer_mechanical','washer_electronics']},
 {match:/nevera|refrigerador|congelador/i,required:['refrigeration_diagnostics'],bonus:['no_frost_systems','compressor_replacement','refrigerant_handling']},
 {match:/aire|ac\\b|climatiz/i,required:['ac_diagnostics'],bonus:['ac_installation','ac_maintenance','inverter_electronics','electrical_safety']},
 {match:/cuarto frío|cuarto frio|vitrina|comercial|industrial|máquina de hielo/i,required:['commercial_refrigeration'],bonus:['cold_rooms','ice_machines','refrigerant_handling','brazing_and_leak_repair']}
];
const norm=v=>String(v||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').trim().toLocaleLowerCase('es');
export default handler(async(req,res)=>{
 await ensureSchema();
 const me=await requireUser(req);
 await requirePlatformSuperAdmin(me);
 await requirePermission(me,'orders.assign');
 const orderId=typeof req.query.order_id==='string'?req.query.order_id:'';
 if(!orderId)return res.status(400).json({error:'Falta order_id.'});
 const sql=db();
 const [order]=await sql`select * from service_orders where id=${orderId} and organization_id=${me.organization_id}`;
 if(!order)return res.status(404).json({error:'Orden no encontrada.'});
 const text=[order.equipment,order.service_type,order.description].join(' ');
 const rule=serviceRules[order.service_slug]||keywordRules.find(x=>x.match.test(text));
 const required=rule?.required||[],bonus=rule?.bonus||[];
 const rows=await sql`
  select u.id,u.full_name,p.city,p.department,p.onboarding_status,p.service_radius_km,
   coalesce(p.availability_status,'available') availability_status,
   coalesce(p.max_active_orders,3) max_active_orders,
   coalesce((select count(*)::int from service_orders so where so.organization_id=${me.organization_id} and so.assigned_to=u.id and so.status not in ('Terminado','Pagado','Cancelado')),0) active_orders,
   coalesce((select count(*)::int from service_orders so where so.organization_id=${me.organization_id} and so.assigned_to=u.id and so.status in ('Terminado','Pagado')),0) completed_orders,
   coalesce((select round(avg(r.rating)::numeric,2) from technician_service_reviews r where r.organization_id=${me.organization_id} and r.technician_id=u.id),0) rating,
   coalesce((select count(*)::int from technician_service_reviews r where r.organization_id=${me.organization_id} and r.technician_id=u.id),0) review_count,
   coalesce((select json_agg(json_build_object('code',sc.code,'name',sc.name,'level',ts.declared_level,'status',ts.verification_status,'years',ts.years_experience)) from technician_skills ts join technician_skill_catalog sc on sc.id=ts.skill_id where ts.organization_id=${me.organization_id} and ts.user_id=u.id),'[]'::json) skills,
   coalesce((select json_agg(json_build_object('city',z.city,'department',z.department)) from technician_coverage_zones z where z.organization_id=${me.organization_id} and z.user_id=u.id and z.active=true),'[]'::json) coverage_zones
  from users u left join technician_profiles p on p.user_id=u.id and p.organization_id=u.organization_id
  where u.organization_id=${me.organization_id} and u.role='technician' and u.active=true
 `;
 const orderCity=norm(order.city),orderDepartment=norm(order.department),locationKnown=!!(orderCity||orderDepartment);
 const candidates=rows.map(t=>{
  const verified=new Set((t.skills||[]).filter(s=>s.status==='verified').map(s=>s.code));
  const missing=required.filter(c=>!verified.has(c));
  const approved=t.onboarding_status==='approved';
  const capacity=Number(t.active_orders)<Number(t.max_active_orders||3);
  const available=t.availability_status==='available';
  const zones=[{city:t.city,department:t.department},...(t.coverage_zones||[])];
  const zoneMatch=!locationKnown ? false : zones.some(z=>{
   const city=norm(z.city),department=norm(z.department);
   return orderCity ? city===orderCity : (orderDepartment ? department===orderDepartment : false);
  });
  const reasons=[];
  if(!approved)reasons.push('Perfil profesional no aprobado');
  if(missing.length)reasons.push('Competencias verificadas faltantes: '+missing.join(', '));
  if(!available)reasons.push(t.availability_status==='busy'?'Aliado marcado como ocupado':'Aliado no disponible');
  if(!capacity)reasons.push('Capacidad máxima de órdenes activas alcanzada');
  if(!locationKnown)reasons.push('La orden no tiene ciudad registrada');else if(zoneMatch===false)reasons.push('No registra cobertura para la ciudad/departamento solicitado');
  const skillPoints=(required.length-missing.length)*35;
  const bonusMatched=bonus.filter(c=>verified.has(c)).length;
  const zonePoints=zoneMatch===true?30:zoneMatch===null?0:0;
  const ratingPoints=Number(t.rating||0)*3;
  const experiencePoints=Math.min((t.skills||[]).filter(s=>verified.has(s.code)).reduce((sum,s)=>sum+Number(s.years||0),0),20)*.5;
  const workloadPenalty=Number(t.active_orders||0)*7;
  const score=Math.max(0,Math.min(100,skillPoints+bonusMatched*3+zonePoints+ratingPoints+experiencePoints+Math.min(Number(t.completed_orders)||0,20)*.25-workloadPenalty));
  const eligible=approved&&missing.length===0&&available&&capacity&&zoneMatch===true;
  return {...t,missing_skills:missing,verified_bonus_skills:bonusMatched,zone_match:zoneMatch,eligible,score:Math.round(score*10)/10,reasons};
 }).sort((a,b)=>Number(b.eligible)-Number(a.eligible)||b.score-a.score||Number(a.active_orders)-Number(b.active_orders));
 return res.json({order:{id:order.id,service_slug:order.service_slug,city:order.city||'',department:order.department||'',equipment:order.equipment,service_type:order.service_type,address:order.address},required_skills:required,bonus_skills:bonus,matching_policy:{automatic_assignment:false,requires_verified_skills:true,requires_approved_profile:true,checks_availability:true,checks_capacity:true,checks_coverage:true},candidates});
});
