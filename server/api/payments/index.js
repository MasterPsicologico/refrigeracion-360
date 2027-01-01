import { ensureSchema } from '../_lib/schema.js';
import { db } from '../_lib/db.js';
import { handler, requireUser, admin, only, requirePermission } from '../_lib/auth.js';
import {requirePlatformSuperAdmin} from '../_lib/platform-access.js';

const roundMoney = v => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const uuid = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
function parseQr(value) {
  if (typeof value !== 'string') return null;
  const m = value.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  const data = Buffer.from(m[2], 'base64');
  return data.length && data.length <= 1024 * 1024 ? { type: m[1], data } : null;
}

export default handler(async (req, res) => {
  await ensureSchema();
  const me = await requireUser(req), sql = db();

  if (req.method === 'GET') {
    if(me.role!=='technician')await requirePlatformSuperAdmin(me);
    await requirePermission(me,'payments.view');
    const requested = req.query.technician_id;
    const targetId = me.role === 'technician' ? me.id : (uuid(requested) ? requested : null);
    if (me.role === 'technician' && requested && requested !== me.id) return res.status(403).json({ error: 'Solo puedes consultar tu propia cuenta.' });
    if (me.role !== 'technician') await requirePermission(me,'payments.manage');
    if (targetId) {
      const [technician] = await sql`select id,full_name,role from users where id=${targetId} and organization_id=${me.organization_id} and role='technician'`;
      if (!technician) return res.status(404).json({ error: 'Técnico aliado no encontrado.' });
      const [rawProfile] = await sql`select holder_name,nequi_phone,active,qr_image_type,encode(qr_image_data,'base64') as qr_base64,updated_at from technician_payment_profiles where user_id=${targetId} and organization_id=${me.organization_id}`;
      const profile = rawProfile ? { ...rawProfile, qr_data_url: rawProfile.qr_base64 ? `data:${rawProfile.qr_image_type};base64,${rawProfile.qr_base64}` : null } : null;
      const orders = me.role === 'technician' ? await sql`select id,customer_name,equipment,status,quoted_amount,created_at from service_orders where organization_id=${me.organization_id} and assigned_to=${me.id} and status in ('Terminado','Pagado') order by created_at desc limit 100` : [];
      const payments = await sql`select p.*,o.customer_name,o.equipment from service_payment_records p join service_orders o on o.id=p.order_id where p.organization_id=${me.organization_id} and p.technician_id=${targetId} order by p.created_at desc limit 100`;
      const [summary] = await sql`select coalesce(sum(commission_amount) filter(where status='pending'),0)::numeric(14,2) as pending_commission,coalesce(sum(commission_amount) filter(where status='settled'),0)::numeric(14,2) as settled_commission,count(*) filter(where status='pending')::int as pending_count from platform_commission_entries where organization_id=${me.organization_id} and technician_id=${targetId}`;
      const technicians = await sql`
        select u.id,u.full_name,coalesce(p.holder_name,'') as holder_name,coalesce(p.nequi_phone,'') as nequi_phone,
          p.active as qr_active,coalesce(sum(c.commission_amount) filter(where c.status='pending'),0)::numeric(14,2) as pending_commission,
          coalesce(sum(c.commission_amount) filter(where c.status='settled'),0)::numeric(14,2) as settled_commission,
          count(c.id) filter(where c.status='pending')::int as pending_count
        from users u left join technician_payment_profiles p on p.user_id=u.id and p.organization_id=u.organization_id
        left join platform_commission_entries c on c.technician_id=u.id and c.organization_id=u.organization_id
        where u.organization_id=${me.organization_id} and u.role='technician' and u.active=true
        group by u.id,p.holder_name,p.nequi_phone,p.active order by u.full_name
      `;
      const settlements = await sql`select id,period_start,period_end,amount,payment_reference,paid_at from technician_commission_settlements where organization_id=${me.organization_id} and technician_id=${targetId} order by paid_at desc limit 30`;
      return res.json({ technician, technicians: me.role === 'technician' ? [] : technicians, profile, orders, payments, summary, settlements });
    }
    const technicians = await sql`
      select u.id,u.full_name,coalesce(p.holder_name,'') as holder_name,coalesce(p.nequi_phone,'') as nequi_phone,
       p.active as qr_active,coalesce(sum(c.commission_amount) filter(where c.status='pending'),0)::numeric(14,2) as pending_commission,
       coalesce(sum(c.commission_amount) filter(where c.status='settled'),0)::numeric(14,2) as settled_commission,
       count(c.id) filter(where c.status='pending')::int as pending_count
      from users u left join technician_payment_profiles p on p.user_id=u.id and p.organization_id=u.organization_id
      left join platform_commission_entries c on c.technician_id=u.id and c.organization_id=u.organization_id
      where u.organization_id=${me.organization_id} and u.role='technician' and u.active=true
      group by u.id,p.holder_name,p.nequi_phone,p.active order by u.full_name
    `;
    const recent = await sql`select p.id,p.order_id,p.technician_id,u.full_name as technician_name,o.customer_name,p.labor_amount,p.parts_amount,p.total_amount,p.reference,p.status,p.created_at from service_payment_records p join users u on u.id=p.technician_id join service_orders o on o.id=p.order_id where p.organization_id=${me.organization_id} order by p.created_at desc limit 100`;
    const [totals] = await sql`select coalesce(sum(commission_amount) filter(where status='pending'),0)::numeric(14,2) as pending_commission,coalesce(sum(commission_amount) filter(where status='settled'),0)::numeric(14,2) as settled_commission,count(*) filter(where status='pending')::int as pending_count from platform_commission_entries where organization_id=${me.organization_id}`;
    return res.json({ technicians, recent, totals });
  }

  if (!only(req, res, 'POST')) return;
  const body = req.body || {};
  if(me.role!=='technician'&&body.action!=='report_payment')await requirePlatformSuperAdmin(me);

  if (body.action === 'save_profile') {
    const targetId = me.role === 'technician' ? me.id : body.technician_id;
    if (me.role !== 'technician') await requirePermission(me,'payments.manage');
    if (!uuid(targetId)) return res.status(400).json({ error: 'Técnico inválido.' });
    const holder = String(body.holder_name || '').trim();
    const phone = String(body.nequi_phone || '').replace(/[^0-9+]/g, '');
    const qr = parseQr(body.qr_data_url);
    if (holder.length < 3 || holder.length > 120 || !/^\+?[0-9]{10,15}$/.test(phone) || !qr) return res.status(400).json({ error: 'Ingresa titular, número Nequi válido y QR PNG, JPG o WEBP de máximo 1 MB.' });
    const [target] = await sql`select id from users where id=${targetId} and organization_id=${me.organization_id} and role='technician' and active=true`;
    if (!target) return res.status(404).json({ error: 'Técnico aliado no encontrado o inactivo.' });
    await sql`
      insert into technician_payment_profiles(user_id,organization_id,holder_name,nequi_phone,qr_image_data,qr_image_type,active,updated_at)
      values(${targetId},${me.organization_id},${holder},${phone},${qr.data},${qr.type},true,now())
      on conflict(user_id) do update set organization_id=excluded.organization_id,holder_name=excluded.holder_name,nequi_phone=excluded.nequi_phone,qr_image_data=excluded.qr_image_data,qr_image_type=excluded.qr_image_type,active=true,updated_at=now()
    `;
    return res.json({ ok: true, message: 'QR de Nequi guardado.' });
  }

  if (body.action === 'report_payment') {
    if (me.role !== 'technician') return res.status(403).json({ error: 'El cobro lo reporta el técnico asignado.' });
    if (!uuid(body.order_id)) return res.status(400).json({ error: 'Selecciona una orden válida.' });
    const labor = roundMoney(body.labor_amount), parts = roundMoney(body.parts_amount || 0), total = roundMoney(labor + parts);
    if (!Number.isFinite(labor) || !Number.isFinite(parts) || labor < 0 || parts < 0 || total <= 0 || total > 100000000) return res.status(400).json({ error: 'Revisa mano de obra y repuestos.' });
    const payment = await sql.begin(async tx => {
      const [order] = await tx`select id,status,assigned_to from service_orders where id=${body.order_id} and organization_id=${me.organization_id} for update`;
      if (!order) throw Object.assign(new Error('Orden no encontrada.'), { status: 404 });
      if (order.assigned_to !== me.id) throw Object.assign(new Error('Solo puedes reportar cobros de órdenes asignadas a tu usuario.'), { status: 403 });
      if (!['Terminado','Pagado'].includes(order.status)) throw Object.assign(new Error('La orden debe estar terminada antes de registrar el pago.'), { status: 409 });
      const [profile] = await tx`select user_id from technician_payment_profiles where user_id=${me.id} and organization_id=${me.organization_id} and active=true`;
      if (!profile) throw Object.assign(new Error('Primero registra tu QR de Nequi Negocios.'), { status: 409 });
      const [existing] = await tx`select id from service_payment_records where order_id=${order.id}`;
      if (existing) throw Object.assign(new Error('Esta orden ya tiene un registro de pago. Solicita revisión administrativa.'), { status: 409 });
      const [row] = await tx`insert into service_payment_records(organization_id,order_id,technician_id,labor_amount,parts_amount,total_amount,reference,reported_by) values(${me.organization_id},${order.id},${me.id},${labor},${parts},${total},${String(body.reference||'').trim().slice(0,120)||null},${me.id}) returning *`;
      await tx`insert into order_history(order_id,changed_by,status,event_type,details) values(${order.id},${me.id},${order.status},'payment_reported',${tx.json({payment_id:row.id,total_amount:total})})`;
      return row;
    });
    return res.status(201).json({ payment });
  }

  if (body.action === 'verify_payment') {
    await requirePermission(me,'payments.manage');
    if (!uuid(body.payment_id)) return res.status(400).json({ error: 'Pago inválido.' });
    const payment = await sql.begin(async tx => {
      const [row] = await tx`select * from service_payment_records where id=${body.payment_id} and organization_id=${me.organization_id} for update`;
      if (!row) throw Object.assign(new Error('Registro de pago no encontrado.'), { status: 404 });
      if (row.status !== 'reported') throw Object.assign(new Error('Solo se verifican pagos reportados.'), { status: 409 });
      const [verified] = await tx`update service_payment_records set status='verified',verified_by=${me.id},verified_at=now(),updated_at=now(),verification_note=${String(body.note||'').trim().slice(0,500)||null} where id=${row.id} returning *`;
      const commission = roundMoney(Number(row.labor_amount) * 0.05);
      await tx`insert into platform_commission_entries(organization_id,order_id,payment_id,technician_id,basis_amount,rate_bps,commission_amount) values(${me.organization_id},${row.order_id},${row.id},${row.technician_id},${row.labor_amount},500,${commission}) on conflict(order_id) do nothing`;
      await tx`insert into order_history(order_id,changed_by,status,event_type,details) select ${row.order_id},${me.id},o.status,'payment_verified',${tx.json({payment_id:row.id,commission_amount:commission})} from service_orders o where o.id=${row.order_id}`;
      return verified;
    });
    return res.json({ payment, commission_amount: roundMoney(Number(payment.labor_amount) * 0.05) });
  }

  if (body.action === 'settle_commissions') {
    await requirePermission(me,'payments.manage');
    const technicianId=body.technician_id,start=String(body.period_start||''),end=String(body.period_end||''),reference=String(body.payment_reference||'').trim().slice(0,120);
    if (!uuid(technicianId)||!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||end<start||reference.length<3) return res.status(400).json({error:'Selecciona técnico, período y referencia del pago recibido.'});
    const settlement=await sql.begin(async tx=>{
      const [technician]=await tx`select id from users where id=${technicianId} and organization_id=${me.organization_id} and role='technician'`;
      if(!technician)throw Object.assign(new Error('Técnico no encontrado.'),{status:404});
      const entries=await tx`select id,commission_amount from platform_commission_entries where organization_id=${me.organization_id} and technician_id=${technicianId} and status='pending' and created_at::date between ${start}::date and ${end}::date for update`;
      const amount=roundMoney(entries.reduce((sum,row)=>sum+Number(row.commission_amount),0));
      if(!entries.length||amount<=0)throw Object.assign(new Error('No hay comisiones pendientes en ese período.'),{status:409});
      const [row]=await tx`insert into technician_commission_settlements(organization_id,technician_id,period_start,period_end,amount,payment_reference,recorded_by) values(${me.organization_id},${technicianId},${start}::date,${end}::date,${amount},${reference},${me.id}) returning *`;
      await tx`update platform_commission_entries set status='settled',settlement_id=${row.id},settled_at=now() where id=any(${entries.map(e=>e.id)})`;
      return row;
    });
    return res.status(201).json({settlement});
  }
  return res.status(400).json({error:'Acción financiera no reconocida.'});
});
