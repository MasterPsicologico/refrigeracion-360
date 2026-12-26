import {db} from '../_lib/db.js';
import {ensureSchema} from '../_lib/schema.js';
import {handler,requireUser,requirePermission} from '../_lib/auth.js';

const clean=(value,max=180)=>String(value??'').replace(/[<>]/g,'').trim().slice(0,max);
const phoneOf=value=>String(value||'').replace(/[^0-9+]/g,'').slice(0,30);

export default handler(async(req,res)=>{
 if(!['GET','POST'].includes(req.method)){
  res.setHeader('Allow','GET, POST');
  return res.status(405).json({error:'Método no permitido.'});
 }
 await ensureSchema();
 const me=await requireUser(req);
 if(!['owner','admin'].includes(me.role))return res.status(403).json({error:'Solo el propietario o administrador puede acceder al Cuaderno Digital.'});
 const sql=db();
 if(req.method==='GET'){
  await requirePermission(me,'orders.view');
  // Importa de forma idempotente los clientes históricos que solo existían en órdenes.
  await sql`
   insert into customers(organization_id,full_name,phone_e164,address,city,source)
   select distinct on(regexp_replace(o.phone,'[^0-9+]','','g'))
    o.organization_id,left(o.customer_name,120),left(regexp_replace(o.phone,'[^0-9+]','','g'),30),
    left(coalesce(o.address,''),300),left(coalesce(o.city,''),100),'legacy_order'
   from service_orders o
   where o.organization_id=${me.organization_id}
    and length(regexp_replace(o.phone,'[^0-9]','','g'))>=7
   order by regexp_replace(o.phone,'[^0-9+]','','g'),o.created_at desc
   on conflict(organization_id,phone_e164) do update set
    full_name=case when customers.full_name='' then excluded.full_name else customers.full_name end,
    address=case when customers.address='' then excluded.address else customers.address end,
    city=case when customers.city='' then excluded.city else customers.city end,
    updated_at=now()
  `;
  await sql`
   update service_orders o set customer_id=c.id
   from customers c
   where o.organization_id=${me.organization_id} and c.organization_id=o.organization_id
    and o.customer_id is null
    and regexp_replace(o.phone,'[^0-9+]','','g')=c.phone_e164
  `;
  const q=clean(req.query?.q,100);
  const rows=await sql`
   select c.id,c.full_name,c.phone_e164,c.address,c.city,c.notes,c.created_at,
    count(o.id)::int as orders_count,max(o.created_at) as last_service_at,
    (select json_build_object('equipment',last_o.equipment,'service_type',last_o.service_type,'description',last_o.description,'service_slug',last_o.service_slug,'created_at',last_o.created_at)
     from service_orders last_o where last_o.organization_id=c.organization_id
      and (last_o.customer_id=c.id or regexp_replace(last_o.phone,'[^0-9+]','','g')=c.phone_e164)
     order by last_o.created_at desc limit 1) as last_service
   from customers c left join service_orders o on o.organization_id=c.organization_id
    and (o.customer_id=c.id or regexp_replace(o.phone,'[^0-9+]','','g')=c.phone_e164)
   where c.organization_id=${me.organization_id}
    and (${q}='' or c.full_name ilike '%'||${q}||'%' or c.phone_e164 ilike '%'||${q}||'%' or c.address ilike '%'||${q}||'%' or c.city ilike '%'||${q}||'%')
   group by c.id order by c.full_name asc limit 500
  `;
  return res.status(200).json({customers:rows});
 }
 await requirePermission(me,'orders.create');
 const fullName=clean(req.body?.full_name,120),phone=phoneOf(req.body?.phone);
 if(fullName.length<2||phone.replace(/\D/g,'').length<7)return res.status(400).json({error:'El nombre y un teléfono válido son obligatorios.'});
 const [customer]=await sql`
  insert into customers(organization_id,full_name,phone_e164,address,city,notes,source)
  values(${me.organization_id},${fullName},${phone},${clean(req.body?.address,300)},${clean(req.body?.city,100)},${clean(req.body?.notes,1000)},'manual')
  on conflict(organization_id,phone_e164) do update set full_name=excluded.full_name,
   address=case when excluded.address='' then customers.address else excluded.address end,
   city=case when excluded.city='' then customers.city else excluded.city end,
   notes=case when excluded.notes='' then customers.notes else excluded.notes end,updated_at=now()
  returning *
 `;
 return res.status(201).json({customer,message:'Cliente guardado en el Cuaderno Digital.'});
});
