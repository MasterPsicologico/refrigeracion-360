import { ensureSchema } from '../_lib/schema.js';
import { db } from '../_lib/db.js';
import { handler, requireUser, admin, only, requirePermission } from '../_lib/auth.js';
import bcrypt from 'bcryptjs';
import {requirePlatformSuperAdmin} from '../_lib/platform-access.js';

const validDate = value => {
  if (value === null || value === '') return true;
  if (typeof value !== 'string') return false;
  const parts = value.split('-').map(Number);
  if (parts.length !== 3 || parts.some(part => !Number.isInteger(part))) return false;
  const [year, month, day] = parts;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day;
};

export default handler(async (req, res) => {
  const me = await requireUser(req);
  await requirePlatformSuperAdmin(me);
  const sql = db();

  if (req.method === 'GET') {
    await requirePermission(me,'team.view');
    const userId = typeof req.query.user_id === 'string' ? req.query.user_id : '';
    if (req.query.activity === '1') {
      const activity = await sql`select a.id,a.event_type,a.details,a.created_at,u.full_name as user_name,u.username as user_username,u.role as user_role,actor.full_name as actor_name from user_activity a join users u on u.id=a.user_id left join users actor on actor.id=a.actor_id where a.organization_id=${me.organization_id} order by a.created_at desc limit 40`;
      return res.json({activity});
    }
    if (!userId) {
      const rows = await sql`
        select u.id,u.username,u.full_name,u.role,u.active,u.created_at,
          to_char(u.date_of_birth,'YYYY-MM-DD') as date_of_birth,to_char(u.employment_start_date,'YYYY-MM-DD') as employment_start_date,u.deleted_at,u.profile_image_updated_at,
          (select count(*)::int from service_orders o where o.assigned_to=u.id and o.status not in ('Terminado','Pagado','Cancelado')) as active_orders,
          (select count(*)::int from service_orders o where o.assigned_to=u.id and o.status in ('Terminado','Pagado')) as completed_orders
        from users u
        where u.organization_id=${me.organization_id}
        order by u.active desc,u.created_at desc
      `;
      return res.json({ users: rows });
    }

    const [member] = await sql`
      select u.id,u.username,u.full_name,u.role,u.active,u.created_at,
        to_char(u.date_of_birth,'YYYY-MM-DD') as date_of_birth,to_char(u.employment_start_date,'YYYY-MM-DD') as employment_start_date,u.deleted_at,u.profile_image_updated_at
      from users u
      where u.id=${userId} and u.organization_id=${me.organization_id}
    `;
    if (!member) return res.status(404).json({ error: 'Usuario no encontrado.' });

    const [performance] = await sql`
      select
        count(distinct o.id) filter (where o.assigned_to=${userId} or exists (
          select 1 from order_history ah where ah.order_id=o.id
            and ah.event_type='assignment' and ah.details->>'to'=${userId}
        ))::int as total_orders,
        count(distinct o.id) filter (where o.status in ('Terminado','Pagado') and (
          o.assigned_to=${userId} or exists (
            select 1 from order_history ah where ah.order_id=o.id
              and ah.event_type='assignment' and ah.details->>'to'=${userId}
          )
        ))::int as completed_orders,
        count(distinct o.id) filter (where o.status not in ('Terminado','Pagado','Cancelado') and o.assigned_to=${userId})::int as active_orders,
        count(distinct o.id) filter (where o.status='Cancelado' and (
          o.assigned_to=${userId} or exists (
            select 1 from order_history ah where ah.order_id=o.id
              and ah.event_type='assignment' and ah.details->>'to'=${userId}
          )
        ))::int as canceled_orders
      from service_orders o
      where o.organization_id=${me.organization_id}
    `;
    const monthly = await sql`
      select to_char(date_trunc('month',h.created_at),'YYYY-MM') as month,
        count(*) filter (where h.event_type='assignment' and h.details->>'to'=${userId})::int as assigned,
        count(*) filter (where h.event_type='status' and h.status in ('Terminado','Pagado') and h.changed_by=${userId})::int as completed
      from order_history h
      join service_orders o on o.id=h.order_id
      where o.organization_id=${me.organization_id}
        and h.created_at >= date_trunc('month',now()) - interval '5 months'
        and ((h.event_type='assignment' and h.details->>'to'=${userId}) or (h.event_type='status' and h.changed_by=${userId}))
      group by date_trunc('month',h.created_at)
      order by date_trunc('month',h.created_at)
    `;
    const activity = await sql`
      select id,event_type,details,created_at
      from user_activity
      where organization_id=${me.organization_id} and user_id=${userId}
      order by created_at desc limit 50
    `;
    const assignments = await sql`
      select h.id,h.event_type,h.status,h.details,h.created_at,
        o.id as order_id,o.customer_name
      from order_history h
      join service_orders o on o.id=h.order_id
      where o.organization_id=${me.organization_id}
        and ((h.event_type='assignment' and h.details->>'to'=${userId})
          or (h.event_type='status' and h.changed_by=${userId}))
      order by h.created_at desc limit 50
    `;
    return res.json({ user: member, performance, monthly, activity, assignments });
  }

  if (req.method === 'POST') {
    // Las lecturas no deben ejecutar migraciones DDL; reservarlas para escrituras.
    await ensureSchema();
    await requirePermission(me,'team.manage');
    const normalizedUsername = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const full_name = typeof req.body?.full_name === 'string' ? req.body.full_name.trim() : '';
    const { role, date_of_birth, employment_start_date } = req.body || {};
    if (!normalizedUsername || !password || !full_name || !['admin','technician','customer'].includes(role)) {
      return res.status(400).json({ error: 'Completa el nombre, el usuario, la contraseña y selecciona un rol válido.' });
    }
    if (normalizedUsername.length > 60 || !/^[a-zA-Z0-9._-]+$/.test(normalizedUsername)) {
      return res.status(400).json({ error: 'El usuario debe tener hasta 60 caracteres y solo puede incluir letras, números, punto, guion o guion bajo.' });
    }
    if (password.length < 10) return res.status(400).json({ error: 'La contraseña debe tener al menos 10 caracteres.' });
    if (!validDate(date_of_birth) || !validDate(employment_start_date)) return res.status(400).json({ error: 'Una fecha no es válida. Selecciona nuevamente el día, mes y año.' });
    const hash = await bcrypt.hash(password,12);
    let u;
    try {
      await sql.begin(async tx => {
        const [created] = await tx`
          insert into users(organization_id,username,password_hash,full_name,role,date_of_birth,employment_start_date)
          values(${me.organization_id},${normalizedUsername},${hash},${full_name},${role},${date_of_birth||null},${employment_start_date||null})
          returning id,username,full_name,role,active,created_at,date_of_birth,employment_start_date
        `;
        await tx`insert into user_activity(organization_id,user_id,actor_id,event_type,details)
          values(${me.organization_id},${created.id},${me.id},'account_created',${tx.json({role:created.role})})`;
        u = created;
      });
    } catch (error) {
      if (error?.code === '23505') return res.status(409).json({ error: 'Ese nombre de usuario ya existe. Elige uno diferente.' });
      throw error;
    }
    return res.status(201).json({ user:u });
  }

  if (req.method === 'PATCH') {
    await requirePermission(me,'team.manage');
    const userId = typeof req.query.user_id === 'string' ? req.query.user_id : '';
    if (!userId) return res.status(400).json({ error: 'Falta el identificador del usuario.' });
    const body = req.body || {};
    const has = key => Object.prototype.hasOwnProperty.call(body,key);
    const [target] = await sql`select id,role,active from users where id=${userId} and organization_id=${me.organization_id}`;
    const isSelfOwner = Boolean(target && target.role === 'owner' && target.id === me.id);
    // La cuenta propietaria sigue protegida frente a cambios de estado y administración ajena,
    // pero el propio propietario puede editar sus datos personales y fechas laborales.
    if (!target || (target.role === 'owner' && !isSelfOwner)) return res.status(404).json({ error: 'Usuario no encontrado o protegido.' });
    if (isSelfOwner && (has('active') || has('password'))) {
      return res.status(403).json({ error: 'Por seguridad, el propietario no puede cambiar el estado ni restablecer su contraseña desde la administración del equipo.' });
    }
    if (me.role !== 'owner' && target.role !== 'technician' && target.role !== 'customer') {
      return res.status(403).json({ error: 'Solo el propietario puede administrar cuentas de administrador.' });
    }
    const fields = ['full_name','date_of_birth','employment_start_date','active'];
    if (!fields.some(has) && !has('password')) return res.status(400).json({ error: 'No hay cambios para guardar.' });
    if (has('full_name') && (typeof body.full_name !== 'string' || !body.full_name.trim() || body.full_name.trim().length>120)) return res.status(400).json({ error: 'El nombre debe tener entre 1 y 120 caracteres.' });
    if (has('date_of_birth') && !validDate(body.date_of_birth)) return res.status(400).json({ error: 'Fecha de nacimiento inválida.' });
    if (has('employment_start_date') && !validDate(body.employment_start_date)) return res.status(400).json({ error: 'Fecha de inicio laboral inválida.' });
    if (has('active') && typeof body.active !== 'boolean') return res.status(400).json({ error: 'Estado de cuenta inválido.' });
    if (has('password') && (typeof body.password !== 'string' || body.password.length<10)) return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 10 caracteres.' });

    if (has('active') && body.active === false) {
      const [counts] = await sql`select count(*)::int as total from service_orders where assigned_to=${userId} and status not in ('Terminado','Pagado','Cancelado')`;
      if (counts.total>0) return res.status(409).json({ error: 'Antes de desactivar esta cuenta, reasigna sus órdenes activas.' });
    }

    const updates = [];
    if (has('full_name')) updates.push('profile');
    if (has('date_of_birth') || has('employment_start_date')) updates.push('dates');
    if (has('password')) updates.push('password');
    if (has('active')) updates.push('account');
    let updated;
    await sql.begin(async tx => {
      if (has('full_name')) await tx`update users set full_name=${body.full_name.trim()} where id=${userId} and organization_id=${me.organization_id}`;
      if (has('date_of_birth') && has('employment_start_date')) {
        await tx`update users set date_of_birth=${body.date_of_birth || null}::date, employment_start_date=${body.employment_start_date || null}::date where id=${userId} and organization_id=${me.organization_id}`;
      } else if (has('date_of_birth')) {
        await tx`update users set date_of_birth=${body.date_of_birth || null}::date where id=${userId} and organization_id=${me.organization_id}`;
      } else if (has('employment_start_date')) {
        await tx`update users set employment_start_date=${body.employment_start_date || null}::date where id=${userId} and organization_id=${me.organization_id}`;
      }
      if (has('password')) { const passwordHash=await bcrypt.hash(body.password,12); await tx`update users set password_hash=${passwordHash} where id=${userId} and organization_id=${me.organization_id}`; }
      if (has('active')) await tx`update users set active=${body.active}, deleted_at=case when ${body.active} then null else now() end where id=${userId} and organization_id=${me.organization_id}`;
      const [saved]=await tx`select id,username,full_name,role,active,created_at,to_char(date_of_birth,'YYYY-MM-DD') as date_of_birth,to_char(employment_start_date,'YYYY-MM-DD') as employment_start_date,deleted_at from users where id=${userId} and organization_id=${me.organization_id}`;
      if (!saved) throw Object.assign(new Error('No se pudo guardar el usuario. No se encontró dentro de la organización.'),{status:404});
      if (has('date_of_birth') && (saved.date_of_birth||'') !== (body.date_of_birth||'')) throw new Error('La fecha de nacimiento no quedó guardada correctamente.');
      if (has('employment_start_date') && (saved.employment_start_date||'') !== (body.employment_start_date||'')) throw new Error('La fecha de inicio laboral no quedó guardada correctamente.');
      updated=saved;
      for (const type of updates) await tx`insert into user_activity(organization_id,user_id,actor_id,event_type,details) values(${me.organization_id},${userId},${me.id},${type==='password'?'password_reset':type==='account'?'account_status_changed':'profile_updated'},${tx.json({fields:updates,active:has('active')?body.active:target.active})})`;
    });
    return res.json({ user:updated, message:has('password')?'Contraseña restablecida.':'Perfil actualizado.' });
  }

  if (req.method === 'DELETE') {
    await requirePermission(me,'team.manage');
    const userId = typeof req.query.user_id === 'string' ? req.query.user_id : '';
    if (!userId) return res.status(400).json({ error: 'Falta el identificador del usuario.' });
    const [target] = await sql`select id,role from users where id=${userId} and organization_id=${me.organization_id}`;
    if (!target || target.role === 'owner') return res.status(404).json({ error: 'Usuario no encontrado o protegido.' });
    if (me.role !== 'owner' && target.role !== 'technician' && target.role !== 'customer') return res.status(403).json({ error: 'Solo el propietario puede eliminar cuentas de administrador.' });
    const [counts] = await sql`select count(*)::int as total from service_orders where assigned_to=${userId} and status not in ('Terminado','Pagado','Cancelado')`;
    if (counts.total>0) return res.status(409).json({ error: 'Antes de eliminar esta cuenta, reasigna sus órdenes activas.' });
    await sql`update users set active=false,deleted_at=coalesce(deleted_at,now()) where id=${userId}`;
    await sql`insert into user_activity(organization_id,user_id,actor_id,event_type,details)
      values(${me.organization_id},${userId},${me.id},'account_deactivated',${sql.json({reason:'admin_action'})})`;
    return res.json({ ok:true, message:'Cuenta desactivada. Su historial laboral se conservó.' });
  }

  res.setHeader('Allow','GET, POST, PATCH, DELETE');
  return res.status(405).json({ error:'Método no permitido.' });
});