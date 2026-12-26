import { ensureSchema } from '../../_lib/schema.js';
import { db } from '../../_lib/db.js';
import { handler, only } from '../../_lib/auth.js';
export default handler(async(req,res)=>{
 await ensureSchema();if(!only(req,res,'GET'))return;
 const sql=db(),id=String(req.query.id||'');
 const [user]=await sql`select u.id,u.full_name,p.public_bio,p.city,p.department,p.profile_visible from users u join technician_profiles p on p.user_id=u.id and p.organization_id=u.organization_id where u.id=${id} and u.active=true and p.onboarding_status='approved' and p.profile_visible=true`;
 if(!user)return res.status(404).json({error:'Perfil público no disponible.'});
 const skills=await sql`select sc.category,sc.name,ts.declared_level from technician_skills ts join technician_skill_catalog sc on sc.id=ts.skill_id where ts.user_id=${id} and ts.verification_status='verified' order by sc.category,sc.name`;
 const [stats]=await sql`select count(*) filter(where o.status in ('Terminado','Pagado'))::int as completed_orders,coalesce(round(avg(r.rating)::numeric,1),0) as rating,count(r.id)::int as reviews from service_orders o left join technician_service_reviews r on r.order_id=o.id where o.assigned_to=${id}`;
 return res.json({technician:user,skills,stats});
});
