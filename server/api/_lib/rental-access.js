import {db} from './db.js';
import {isPlatformSuperAdmin} from './platform-access.js';
export async function listRentalBusinesses(user){
 const sql=db(),platformAdmin=await isPlatformSuperAdmin(user);
 return sql`select b.id,b.name,case when (b.organization_id=${user.organization_id} and ${user.role==='owner'}) or m.role='admin' then b.access_code else null end as access_code,b.is_default,b.active,b.service_city,b.service_department,b.service_address,b.service_latitude,b.service_longitude,b.service_area_enabled,
  case when b.organization_id=${user.organization_id} and ${user.role==='owner'} then b.access_code else null end as share_code,
  m.role as membership_role,
  (select count(*)::int from rental_business_members x where x.rental_business_id=b.id and x.active=true) as members_count
  from rental_businesses b
  left join rental_business_members m on m.rental_business_id=b.id and m.user_id=${user.id} and m.active=true
  where b.active=true and (${platformAdmin} or (b.organization_id=${user.organization_id} and ${user.role==='owner'}) or m.user_id=${user.id})
  order by (b.organization_id=${user.organization_id} and b.is_default) desc,b.created_at`;
}
export async function rentalBusinessAccess(user,businessId=''){
 const sql=db(),platformAdmin=await isPlatformSuperAdmin(user);let business;
 if(businessId){
  const [candidate]=await sql`select * from rental_businesses where id=${businessId} and active=true`;
  if(candidate&&platformAdmin)business=candidate;
  else if(candidate&&candidate.organization_id===user.organization_id&&user.role==='owner')business=candidate;
  else if(candidate){
   const [member]=await sql`select b.*,m.role as membership_role from rental_business_members m
    join rental_businesses b on b.id=m.rental_business_id
    where b.id=${businessId} and m.user_id=${user.id} and m.active=true and b.active=true`;
   business=member;
  }
 }else if(user.role==='owner'){
  const [own]=await sql`select * from rental_businesses where organization_id=${user.organization_id} and active=true order by is_default desc,created_at limit 1`;
  business=own;
  if(!business){const [linked]=await sql`select b.*,m.role as membership_role from rental_business_members m join rental_businesses b on b.id=m.rental_business_id where m.user_id=${user.id} and m.active=true and b.active=true order by b.created_at limit 1`;business=linked;}
 }else{
  const [linked]=await sql`select b.*,m.role as membership_role from rental_business_members m join rental_businesses b on b.id=m.rental_business_id
   where m.user_id=${user.id} and m.active=true and b.active=true order by b.is_default desc,b.created_at limit 1`;
  business=linked;
 }
 if(!business)throw Object.assign(new Error('No tienes acceso a esta empresa de alquiler. Vincula tu cuenta con su código de seis dígitos o solicita autorización.'),{status:403});
 const isPlatformOwner=platformAdmin||(user.role==='owner'&&business.organization_id===user.organization_id);
 return {business,role:isPlatformOwner?'owner':business.membership_role,canManage:isPlatformOwner||business.membership_role==='admin'};
}
