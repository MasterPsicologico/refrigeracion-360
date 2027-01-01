import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { ensureRentalSchema } from '../_lib/rental-schema.js';
import { handler, requireUser, admin, only, requirePermission } from '../_lib/auth.js';
import { ordersScopeFor } from '../_lib/orders-scope.js';
import { requirePlatformSuperAdmin } from '../_lib/platform-access.js';

export default handler(async (req, res) => {
  await ensureSchema();
  if(req.method!=='GET') await ensureRentalSchema();
  const me = await requireUser(req);
  if (req.method === 'GET') {
    await requirePermission(me,'orders.view');
    const scope = ordersScopeFor(me);
    const rows = scope === 'platform_global' || scope === 'assigned_only' ? await db()`
      select o.*, u.full_name as assigned_to_name, sc.name as service_name, sc.color as service_color, sc.icon as service_icon,
        to_char(coalesce(o.scheduled_at,o.created_at) at time zone 'America/Bogota','YYYY-MM-DD') as service_date,
        (select max(h.created_at) from order_history h where h.order_id = o.id) as last_activity_at,
        null::uuid as rental_business_id, null::text as rental_business_name, null::text as rental_status,
        null::text as pickup_worker_name, null::text as machine_code,
        'service'::text as source_type, o.id as source_id,
        false as is_rental
      from service_orders o
      left join users u on u.id = o.assigned_to
      left join service_catalog sc on sc.organization_id = o.organization_id
        and (sc.id = o.service_id or (o.service_id is null and sc.slug = o.service_slug))
      where o.organization_id = ${me.organization_id} and o.archived_at is null
        and (${scope === 'platform_global'} or ( ${scope === 'assigned_only'} and o.assigned_to = ${me.id}))
      order by o.created_at desc
    ` : [];
    // El owner de plataforma es el único que recibe el universo global.
    // Admins de tienda solo reciben alquileres de membresías admin activas.
    // Técnicos solo reciben alquileres que tengan asignados y en empresas donde sigan vinculados.
    const rentalRows = await db()`
      select r.id, r.id as source_id, 'rental'::text as source_type,
        r.organization_id, r.rental_business_id, r.customer_id, r.customer_name, r.phone, r.address, r.city,
        'Lavadora ' || coalesce(m.asset_code,'sin código') as equipment,
        'Alquiler'::text as service_type, coalesce(r.notes,'Alquiler de lavadora') as description,
        null::timestamptz as scheduled_at,
        to_char(r.created_at at time zone 'America/Bogota','YYYY-MM-DD') as service_date,
        r.amount + coalesce(r.delivery_fee,0) as quoted_amount,
        r.created_at, r.updated_at, r.created_by, r.delivery_worker_id as assigned_to,
        du.full_name as assigned_to_name,
        'alquiler-lavadoras'::text as service_slug,
        'Alquiler de lavadoras'::text as service_name,
        '#1598c4'::text as service_color, '🧺'::text as service_icon,
        r.status as rental_status, r.worker_assignment_status, r.estimated_delivery_at, r.delivered_at, r.pickup_at, r.collected_at,
        b.name as rental_business_name, m.asset_code as machine_code, pu.full_name as pickup_worker_name,
        case
          when r.status in ('delivered','pickup_scheduled','pickup_worker_assigned') and r.pickup_at is not null and r.pickup_at < now() then 'Recogida vencida'
          when r.status='confirmed' then 'Aceptado'
          when r.status='received' then 'Pendiente'
          when r.status='washer_assigned' then 'Asignado'
          when r.status='preparing' then 'En proceso'
          when r.status in ('worker_en_route','worker_arrived') then 'En camino'
          when r.status='delivered' then 'En uso'
          when r.status in ('pickup_scheduled','pickup_worker_assigned') then 'Recogida programada'
          when r.status in ('pickup_en_route','pickup_arrived') then 'En recogida'
          when r.status in ('collected','inspected','available') then 'Finalizado'
          when r.status='cancelled' then 'Cancelado'
          else 'Pendiente'
        end as status,
        true as is_rental,
        (select max(e.created_at) from rental_order_events e where e.rental_order_id=r.id and e.rental_business_id=r.rental_business_id) as last_activity_at
      from rental_orders r
      join rental_businesses b on b.id=r.rental_business_id and b.organization_id=r.organization_id
      left join rental_machines m on m.id=r.machine_id and m.rental_business_id=r.rental_business_id
      left join users du on du.id=r.delivery_worker_id
      left join users pu on pu.id=r.pickup_worker_id
      where r.organization_id=${me.organization_id}
        and (
          r.archived_at is null
          or (
            ${scope === 'assigned_only'}
            and (r.delivery_worker_id=${me.id} or r.pickup_worker_id=${me.id})
            and r.status not in ('available','cancelled','collected','inspected')
          )
        )
        and (
          ${scope === 'platform_global'}
          or (
            ${scope === 'rental_businesses'}
            and exists (
              select 1 from rental_business_members bm
              where bm.rental_business_id=r.rental_business_id
                and bm.organization_id=r.organization_id
                and bm.user_id=${me.id}
                and bm.active=true
                and bm.role='admin'
            )
          )
          or (
            ${scope === 'assigned_only'}
            and (r.delivery_worker_id=${me.id} or r.pickup_worker_id=${me.id})
            and exists (
              select 1 from rental_business_members bm
              where bm.rental_business_id=r.rental_business_id
                and bm.organization_id=r.organization_id
                and bm.user_id=${me.id}
                and bm.active=true
            )
          )
        )
      order by r.created_at desc
    `;
    const businesses = scope === 'platform_global' ? await db()`
      select id, name, active from rental_businesses
      where organization_id=${me.organization_id}
      order by is_default desc, created_at asc
    ` : [];
    return res.json({ orders: [...rows, ...rentalRows].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)), businesses, scope });
  }
  if (!only(req, res, 'POST')) return;
  await requirePlatformSuperAdmin(me);
  await requirePermission(me,'orders.create');
  const { customer_name, phone, address, city, equipment, service_type, description, scheduled_at, quoted_amount, service_slug } = req.body || {};
  const fullName=String(customer_name||'').trim().slice(0,120);
  const phoneNormalized=String(phone||'').replace(/[^0-9+]/g,'').slice(0,30);
  const cleanAddress=String(address||'').trim().slice(0,300);
  if (fullName.length<2 || phoneNormalized.replace(/\\D/g,'').length<7 || !cleanAddress) {
    return res.status(400).json({ error: 'Completa el nombre, un teléfono válido y la dirección del cliente.' });
  }
  const sql=db();
  const [service] = service_slug ? await sql`select id,slug,equipment,service_type from service_catalog where organization_id=${me.organization_id} and slug=${service_slug} and active=true and archived=false` : [null];
  if(service_slug&&!service)return res.status(400).json({error:'La categoría seleccionada no está activa.'});
  const [customer]=await sql`
    insert into customers(organization_id,full_name,phone_e164,address,city,source)
    values(${me.organization_id},${fullName},${phoneNormalized},${cleanAddress},${String(city||'').trim().slice(0,100)},'service_order')
    on conflict(organization_id,phone_e164) do update set
      full_name=excluded.full_name,
      address=case when excluded.address='' then customers.address else excluded.address end,
      city=case when excluded.city='' then customers.city else excluded.city end,
      updated_at=now()
    returning id
  `;
  const [order] = await sql`
    insert into service_orders
      (organization_id,customer_id,customer_name,phone,address,city,equipment,service_type,description,service_id,service_slug,source_page,scheduled_at,quoted_amount,created_by)
    values
      (${me.organization_id},${customer.id},${fullName},${phoneNormalized},${cleanAddress},${String(city||'').trim().slice(0,100)},${service?.equipment||equipment||'Equipo'},${service?.service_type||service_type||'Reparación'},${String(description||'Solicitud registrada desde el panel.').trim().slice(0,2000)},${service?.id||null},${service?.slug||null},'admin',null,${Number(quoted_amount)||0},${me.id})
    returning *
  `;
  await sql`
    insert into order_history(order_id,changed_by,status,event_type,details)
    values(${order.id},${me.id},${order.status},'created',${sql.json({source:'admin',service_slug:service?.slug||null,customer_id:customer.id})})
  `;
  if(scheduled_at){
    await sql`
      insert into order_history(order_id,changed_by,status,event_type,details)
      values(${order.id},${me.id},${order.status},'schedule_requested',${sql.json({preferred_datetime:scheduled_at,confirmed:false,source:'admin'})})
    `;
  }
  return res.status(201).json({order,customer_id:customer.id});
});
