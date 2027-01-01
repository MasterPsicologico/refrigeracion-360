import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, admin, only, requirePermission } from '../_lib/auth.js';
import { queueAppointmentNotice, dispatchPendingNotifications } from '../_lib/appointment-service.js';
import { requirePlatformSuperAdmin } from '../_lib/platform-access.js';

const states = ['Pendiente','Asignado','Aceptado','En camino','En proceso','Terminado','Pagado','Cancelado'];

export default handler(async (req, res) => {
  await ensureSchema();
  const me = await requireUser(req);
  if (req.method === 'GET') {
    if(me.role!=='technician') await requirePlatformSuperAdmin(me);
    await requirePermission(me,'orders.view');
    const [order] = await db()`
      select o.*, u.full_name as assigned_to_name
      from service_orders o left join users u on u.id = o.assigned_to
      where o.id = ${req.query.id} and o.organization_id = ${me.organization_id} and o.archived_at is null
    `;
    if (!order) return res.status(404).json({ error: 'Orden no encontrada.' });
    if (me.role === 'technician' && order.assigned_to !== me.id) return res.status(403).json({ error: 'Esta orden no está asignada a tu usuario.' });
    if (!['owner','admin','technician'].includes(me.role)) return res.status(403).json({ error: 'No tienes permisos.' });
    const history = await db()`
      select h.id,h.status,h.event_type,h.details,h.created_at,u.full_name as changed_by_name
      from order_history h left join users u on u.id = h.changed_by
      where h.order_id = ${order.id} order by h.created_at asc,h.id asc
    `;
    const attachments = await db()`select id,file_name,content_type,file_size,source,created_at,uploaded_by from order_attachments where order_id = ${order.id} order by created_at desc`;
    return res.json({ order, history, attachments });
  }
  if(req.method==='DELETE'){
    await requirePlatformSuperAdmin(me);
    const sql=db();
    const result=await sql.begin(async tx=>{
      const [current]=await tx`select id,status from service_orders where id=${req.query.id} and organization_id=${me.organization_id} and archived_at is null for update`;
      if(!current)return {missing:true};
      const [updated]=await tx`update service_orders set archived_at=now(),updated_at=now() where id=${current.id} and organization_id=${me.organization_id} and archived_at is null returning id,status`;
      if(!updated)return {missing:true};
      await tx`insert into order_history(order_id,changed_by,status,event_type,details) values(${current.id},${me.id},${current.status},'archived',${tx.json({source:'administrator_card_delete',history_preserved:true})})`;
      return {deleted:true};
    });
    if(result.missing)return res.status(404).json({error:'La orden ya no existe o ya fue retirada.'});
    return res.json({deleted:true,message:'Tarjeta retirada de las listas activas. El historial se conserva.'});
  }
  if (!only(req, res, 'PATCH')) return;
  const isAdmin = me.role==='owner' && me.is_platform_super_admin===true;
  if (!isAdmin && me.role !== 'technician') {
    return res.status(403).json({ error: 'No tienes permisos para modificar esta orden.' });
  }

  const body = req.body || {};
  const hasStatus = Object.prototype.hasOwnProperty.call(body, 'status');
  const hasAssignee = Object.prototype.hasOwnProperty.call(body, 'assigned_to');
  const note = typeof body.note === 'string' ? body.note.trim().slice(0,1000) : '';
  if (!hasStatus && !hasAssignee && !note) {
    return res.status(400).json({ error: 'No hay cambios para guardar.' });
  }
  if (hasStatus) await requirePermission(me,'orders.update');
  if (hasAssignee) await requirePermission(me,'orders.assign');
  if (hasStatus && !states.includes(body.status)) {
    return res.status(400).json({ error: 'Estado inválido.' });
  }
  if (hasAssignee && !isAdmin) {
    return res.status(403).json({ error: 'Solo el administrador puede asignar técnicos.' });
  }

  const sql = db();
  const result = await sql.begin(async tx => {
    const [current] = await tx`
      select * from service_orders
      where id = ${req.query.id} and organization_id = ${me.organization_id}
      for update
    `;
    if (!current) return { missing: true };
    if (!isAdmin && current.assigned_to !== me.id) return { forbidden: true };

    let assignedTo = current.assigned_to;
    let assignedAt = current.assigned_at;
    if (hasAssignee) {
      assignedTo = body.assigned_to || null;
      if (assignedTo) {
        const [technician] = await tx`
          select id from users
          where id = ${assignedTo} and organization_id = ${me.organization_id}
            and role = 'technician' and active = true
        `;
        if (!technician) throw Object.assign(new Error('El técnico seleccionado no existe o no está activo.'), { status: 400 });
        if(assignedTo!==current.assigned_to){
          const [profile]=await tx`select onboarding_status,availability_status,max_active_orders,city from technician_profiles where organization_id=${me.organization_id} and user_id=${assignedTo}`;
          if(!profile||profile.onboarding_status!=='approved')throw Object.assign(new Error('El aliado debe tener su perfil profesional aprobado antes de recibir órdenes.'),{status:409});
          if((profile.availability_status||'available')!=='available')throw Object.assign(new Error('El aliado no está disponible para recibir nuevas órdenes.'),{status:409});
          const [load]=await tx`select count(*)::int as active_orders from service_orders where organization_id=${me.organization_id} and assigned_to=${assignedTo} and status not in ('Terminado','Pagado','Cancelado')`;
          if(Number(load.active_orders)>=Number(profile.max_active_orders||3))throw Object.assign(new Error('El aliado alcanzó su capacidad máxima de órdenes activas.'),{status:409});
          if(!current.city)throw Object.assign(new Error('Registra la ciudad del servicio antes de asignar un aliado para validar su cobertura.'),{status:409});
          if(current.city){
            const [zone]=await tx`select exists(select 1 from technician_coverage_zones where organization_id=${me.organization_id} and user_id=${assignedTo} and active=true and lower(trim(city))=lower(trim(${current.city}))) or lower(trim(coalesce(${profile.city},'')))=lower(trim(${current.city})) as covered`;
            if(!zone.covered)throw Object.assign(new Error('El aliado no registra cobertura para '+current.city+'. Agrega esa ciudad a sus zonas de cobertura antes de asignarlo.'),{status:409});
          }
        }
      }
      assignedAt = assignedTo ? (assignedTo === current.assigned_to ? current.assigned_at : new Date()) : null;

        const serviceText = [current.equipment,current.service_type,current.description].join(' ');
        const requirementRules = [
          {match:/lavadora|lavado|secadora/i,code:'washer_diagnostics'},
          {match:/nevera|refrigerador|congelador/i,code:'refrigeration_diagnostics'},
          {match:/aire|ac\b|climatiz/i,code:'ac_diagnostics'},
          {match:/cuarto frío|cuarto frio|vitrina|comercial|industrial|máquina de hielo/i,code:'commercial_refrigeration'}
        ];
        const requirement = requirementRules.find(rule=>rule.match.test(serviceText));
        if (requirement) {
          const [verified] = await tx`
            select count(*)::int as total
            from technician_skills ts
            join technician_skill_catalog sc on sc.id=ts.skill_id
            join technician_profiles tp on tp.user_id=ts.user_id and tp.organization_id=ts.organization_id
            where ts.organization_id=${me.organization_id} and ts.user_id=${assignedTo}
              and sc.code=${requirement.code} and ts.verification_status='verified' and tp.onboarding_status='approved'
          `;
          if (!verified || verified.total===0) {
            throw Object.assign(new Error('Este aliado no tiene el perfil aprobado o no tiene verificada la competencia obligatoria para este servicio: '+requirement.code+'. Verifica su perfil antes de asignarlo.'),{status:409});
          }
        }
    }

    let nextStatus = hasStatus ? body.status : current.status;
    if (hasStatus && body.status === 'Pagado' && current.status !== 'Terminado' && current.status !== 'Pagado') {
      throw Object.assign(new Error('Para marcar una orden como Pagado, primero debe estar en estado Terminado.'), { status: 409 });
    }
    if (hasStatus && current.status === 'Pagado' && body.status !== 'Pagado') {
      throw Object.assign(new Error('Una orden pagada no puede cambiarse de estado. Si necesitas corregirla, solicita revisión administrativa.'), { status: 409 });
    }
    if (hasAssignee && assignedTo && !hasStatus && current.status === 'Pendiente') nextStatus = 'Asignado';
    if (hasAssignee && !assignedTo && !hasStatus && current.status === 'Asignado') nextStatus = 'Pendiente';
    if (['Asignado','Aceptado','En camino','En proceso','Terminado','Pagado'].includes(nextStatus) && !assignedTo) {
      throw Object.assign(new Error('Primero debes asignar un técnico a esta orden.'), { status: 400 });
    }
    const [updated] = await tx`
      update service_orders
      set status = ${nextStatus},
          assigned_to = ${assignedTo},
          assigned_at = ${assignedAt},
          updated_at = now()
      where id = ${current.id}
      returning *
    `;

    if (nextStatus !== current.status) {
      await tx`
        insert into order_history(order_id, changed_by, status, event_type, details)
        values (${current.id}, ${me.id}, ${nextStatus}, 'status', ${tx.json({ from: current.status, to: nextStatus, note })})
      `;
    }
    if (hasAssignee && assignedTo !== current.assigned_to) {
      const [assignee] = assignedTo
        ? await tx`select full_name from users where id = ${assignedTo}`
        : [{ full_name: null }];
      await tx`
        insert into order_history(order_id, changed_by, status, event_type, details)
        values (${current.id}, ${me.id}, ${nextStatus}, 'assignment', ${tx.json({ from: current.assigned_to, to: assignedTo, technician_name: assignee.full_name })})
      `;
    }
    if (hasAssignee && assignedTo !== current.assigned_to) {
      const [schedule] = await tx`select id from appointment_proposals where organization_id=${me.organization_id}
        and order_id=${current.id} and state in ('waiting_customer','waiting_technician','confirmed') order by created_at desc limit 1`;
      if (schedule || current.scheduled_at) {
        await tx`update appointment_proposals set state='superseded',updated_at=now()
          where organization_id=${me.organization_id} and order_id=${current.id}
            and state in ('waiting_customer','waiting_technician','confirmed')`;
        await tx`update service_orders set scheduled_at=null where id=${current.id} and organization_id=${me.organization_id}`;
        await tx`insert into order_history(order_id,changed_by,status,event_type,details)
          values(${current.id},${me.id},${nextStatus},'schedule_invalidated',${tx.json({reason:'technician_changed',previous_technician:current.assigned_to,new_technician:assignedTo})})`;
        const [conversation] = await tx`select id from whatsapp_conversations where organization_id=${me.organization_id} and related_order_id=${current.id} order by updated_at desc limit 1`;
        await queueAppointmentNotice(tx,{organizationId:me.organization_id,orderId:current.id,conversationId:conversation?.id||null,phone:current.phone,
          eventKey:'schedule-invalidated:'+current.id+':'+String(assignedTo||'unassigned')+':'+Date.now(),
          payload:{kind:'appointment_needs_admin',customer_name:current.customer_name}});
      }
      if (assignedTo) {
        const [conversation] = await tx`select id from whatsapp_conversations where organization_id=${me.organization_id} and related_order_id=${current.id} order by updated_at desc limit 1`;
        await queueAppointmentNotice(tx,{organizationId:me.organization_id,orderId:current.id,conversationId:conversation?.id||null,phone:current.phone,
          eventKey:'order-assigned:'+current.id+':'+assignedTo+':'+Date.now(),
          payload:{kind:'order_assigned',customer_name:current.customer_name}});
      }
    }
    if (nextStatus !== current.status) {
      const [conversation] = await tx`select id from whatsapp_conversations where organization_id=${me.organization_id} and related_order_id=${current.id} order by updated_at desc limit 1`;
      await queueAppointmentNotice(tx,{organizationId:me.organization_id,orderId:current.id,conversationId:conversation?.id||null,phone:current.phone,
        eventKey:'order-status:'+current.id+':'+nextStatus+':'+Date.now(),
        payload:{kind:'order_status',customer_name:current.customer_name,status:nextStatus}});
    }
    if (note) {
      await tx`
        insert into order_history(order_id, changed_by, status, event_type, details)
        values (${current.id}, ${me.id}, ${nextStatus}, 'note', ${tx.json({ note })})
      `;
    }
    return { order: updated };
  });

  if (result.missing) return res.status(404).json({ error: 'Orden no encontrada.' });
  if (result.forbidden) return res.status(403).json({ error: 'Esta orden no está asignada a tu usuario.' });
  const [order] = await db()`
    select o.*, u.full_name as assigned_to_name
    from service_orders o left join users u on u.id = o.assigned_to
    where o.id = ${req.query.id}
  `;
  return res.json({ order });
});
