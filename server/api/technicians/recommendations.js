import { ensureSchema } from '../_lib/schema.js';
import { db } from '../_lib/db.js';
import { handler, requireUser, admin, requirePermission } from '../_lib/auth.js';
const rules=[
 {match:/lavadora|lavado|secadora/i,codes:['washer_diagnostics'],bonus:['washer_mechanical','washer_electronics']},
 {match:/nevera|refrigerador|congelador/i,codes:['refrigeration_diagnostics'],bonus:['no_frost_systems','compressor_replacement','refrigerant_handling']},
 {match:/aire|ac\b|climatiz/i,codes:['ac_diagnostics'],bonus:['ac_installation','ac_maintenance','inverter_electronics','electrical_safety']},
 {match:/cuarto frío|cuarto frio|vitrina|comercial|industrial|máquina de hielo/i,codes:['commercial_refrigeration'],bonus:['cold_rooms','ice_machines','refrigerant_handling','brazing_and_leak_repair']}
];
export default handler(async(req,res)=>{
 await ensureSchema();const me=await requireUser(req);await requirePermission(me,'orders.assign');
 const orderId=typeof req.query.order_id==='string'?req.query.order_id:'';
 if(!orderId)return res.status(400).json({error:'Falta order_id.'});
 const sql=db();
 const [order]=await sql`select * from service_orders where id=${orderId} and organization_id=${me.organization_id}`;
 if(!order)return res.status(404).json({error:'Orden no encontrada.'});
 const text=[order.equipment,order.service_type,order.description].join(' ');
 const rule=rules.find(x=>x.match.test(text));
 const required=rule?.codes||[];
 const bonus=rule?.bonus||[];
 const rows=await sql`
  select u.id,u.full_name,p.city,p.department,p.onboarding_status,p.service_radius_km,
   coalesce((select count(*)::int from service_orders so where so.organization_id=${me.organization_id} and so.assigned_to=u.id and so.status in ('Terminado','Pagado')),0) completed_orders,
   coalesce((select round(avg(r.rating)::numeric,2) from technician_service_reviews r where r.organization_id=${me.organization_id} and r.technician_id=u.id),0) rating,
   coalesce((select count(*)::int from technician_service_reviews r where r.organization_id=${me.organization_id} and r.technician_id=u.id),0) review_count,
   coalesce((select json_agg(json_build_object('code',sc.code,'name',sc.name,'level',ts.declared_level,'status',ts.verification_status)) from technician_skills ts join technician_skill_catalog sc on sc.id=ts.skill_id where ts.organization_id=${me.organization_id} and ts.user_id=u.id),'[]'::json) skills
  from users u left join technician_profiles p on p.user_id=u.id and p.organization_id=u.organization_id
  where u.organization_id=${me.organization_id} and u.role='technician' and u.active=true
 `;
 const candidates=rows.map(t=>{
  const verified=new Set((t.skills||[]).filter(s=>s.status==='verified').map(s=>s.code));
  const missing=required.filter(c=>!verified.has(c));
  if(t.onboarding_status!=='approved')missing.push('perfil profesional no aprobado');
  const matched=bonus.filter(c=>verified.has(c)).length;
  const coverageText=[t.city,t.department].filter(Boolean).join(' ');
  const locationMatch=!coverageText||order.address.toLowerCase().includes(t.city?.toLowerCase()||'\u0000')||order.address.toLowerCase().includes(t.department?.toLowerCase()||'\u0000');
  const score=(required.length-missing.length)*45+matched*8+Math.min(Number(t.completed_orders)||0,100)*.12+Number(t.rating||0)*4+(locationMatch?8:0)+(t.onboarding_status==='approved'?5:0);
  return {...t,missing_skills:missing,verified_bonus_skills:matched,eligible:missing.length===0,score:Math.round(score*10)/10};
 }).sort((a,b)=>Number(b.eligible)-Number(a.eligible)||b.score-a.score);
 return res.json({order:{id:order.id,equipment:order.equipment,service_type:order.service_type,address:order.address},required_skills:required,bonus_skills:bonus,candidates});
});
