import {db} from './db.js';

export async function listRentalBusinesses(user){
 const sql=db();
 if(user.role==='owner')return sql`select b.id,b.name,b.access_code,b.is_default,b.active,b.created_at,
  (select count(*)::int from rental_business_members m where m.rental_business_id=b.id and m.active=true) as members_count
  from rental_businesses b where b.organization_id=${user.organization_id} and b.active=true order by b.is_default desc,b.created_at`;
 return sql`select b.id,b.name,b.is_default,b.active,m.role as membership_role,
  (select count(*)::int from rental_business_members x where x.rental_business_id=b.id and x.active=true) as members_count
  from rental_business_members m join rental_businesses b on b.id=m.rental_business_id
  where m.user_id=${user.id} and m.organization_id=${user.organization_id} and m.active=true and b.active=true
  order by b.is_default desc,b.created_at`;
}

export async function rentalBusinessAccess(user,businessId=''){
 const sql=db();
 let business;
 if(user.role==='owner'){
  const rows=businessId
   ?await sql`select * from rental_businesses where id=${businessId} and organization_id=${user.organization_id} and active=true`
   :await sql`select * from rental_businesses where organization_id=${user.organization_id} and active=true order by is_default desc,created_at limit 1`;
  business=rows[0];
 }else{
  const rows=businessId
   ?await sql`select b.*,m.role as membership_role from rental_business_members m join rental_businesses b on b.id=m.rental_business_id where b.id=${businessId} and b.organization_id=${user.organization_id} and m.user_id=${user.id} and m.active=true and b.active=true`
   :await sql`select b.*,m.role as membership_role from rental_business_members m join rental_businesses b on b.id=m.rental_business_id where b.organization_id=${user.organization_id} and m.user_id=${user.id} and m.active=true and b.active=true order by b.is_default desc,b.created_at limit 1`;
  business=rows[0];
 }
 if(!business)throw Object.assign(new Error('No tienes acceso a esta empresa de alquiler. Vincula tu cuenta con su código de seis dígitos o solicita autorización.'),{status:403});
 return {business,role:user.role==='owner'?'owner':business.membership_role,canManage:user.role==='owner'||business.membership_role==='admin'};
}
