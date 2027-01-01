import { ensureSchema } from '../_lib/schema.js';
import { db } from '../_lib/db.js';
import { handler, requireUser, only, requirePermission } from '../_lib/auth.js';
import { PERMISSIONS, ROLES, ROLE_LABELS, DEFAULT_PERMISSIONS } from '../_lib/permissions.js';
import {requirePlatformSuperAdmin} from '../_lib/platform-access.js';

export default handler(async (req,res) => {
  const me = await requireUser(req);
  await requirePlatformSuperAdmin(me);
  const sql = db();

  if (req.method === 'GET') {
    await requirePermission(me,'team.view');
    const [roleRows, overrideRows, users] = await Promise.all([
      sql`select role,permission_key,allowed from role_permissions where organization_id=${me.organization_id} order by role,permission_key`,
      sql`select user_id,permission_key,allowed from user_permission_overrides where organization_id=${me.organization_id} order by user_id,permission_key`,
      sql`select id,full_name,username,role,active from users where organization_id=${me.organization_id} and role<>'owner' order by full_name`
    ]);
    const rolePermissions = {};
    for (const role of ROLES) {
      rolePermissions[role] = Object.fromEntries(PERMISSIONS.map(p => [p.key, DEFAULT_PERMISSIONS[role]?.includes(p.key) || false]));
    }
    for (const row of roleRows) {
      if (rolePermissions[row.role]) rolePermissions[row.role][row.permission_key] = row.allowed;
    }
    const userOverrides = {};
    for (const row of overrideRows) {
      userOverrides[row.user_id] ||= {};
      userOverrides[row.user_id][row.permission_key] = row.allowed;
    }
    return res.json({permissions:PERMISSIONS,roles:ROLES.map(role=>({key:role,label:ROLE_LABELS[role]})),rolePermissions,userOverrides,users});
  }

  if (!only(req,res,'PATCH')) return;
  // La consulta de permisos es de solo lectura; migrar únicamente al guardar cambios.
  await ensureSchema();
  if (me.role !== 'owner') return res.status(403).json({error:'Solo el propietario puede guardar cambios de permisos.'});
  const body = req.body || {};
  const validKeys = new Set(PERMISSIONS.map(p=>p.key));
  if (body.target === 'role') {
    if (!ROLES.includes(body.role) || !body.permissions || typeof body.permissions !== 'object' || Array.isArray(body.permissions)) {
      return res.status(400).json({error:'Configuración de rol inválida.'});
    }
    const entries = Object.entries(body.permissions);
    if (!entries.length || entries.some(([key,value])=>!validKeys.has(key)||typeof value!=='boolean')) {
      return res.status(400).json({error:'Hay permisos o valores inválidos.'});
    }
    await sql.begin(async tx => {
      for (const [key,allowed] of entries) {
        await tx`
          insert into role_permissions(organization_id,role,permission_key,allowed,updated_by,updated_at)
          values(${me.organization_id},${body.role},${key},${allowed},${me.id},now())
          on conflict(organization_id,role,permission_key) do update
          set allowed=excluded.allowed,updated_by=excluded.updated_by,updated_at=now()
        `;
      }
    });
    return res.json({ok:true,message:'Permisos del rol actualizados.'});
  }
  if (body.target === 'user') {
    if (typeof body.user_id !== 'string' || !body.permissions || typeof body.permissions !== 'object' || Array.isArray(body.permissions)) {
      return res.status(400).json({error:'Configuración individual inválida.'});
    }
    const [target] = await sql`select id,role from users where id=${body.user_id} and organization_id=${me.organization_id} and role<>'owner'`;
    if (!target) return res.status(404).json({error:'Integrante no encontrado o cuenta protegida.'});
    const entries = Object.entries(body.permissions);
    if (!entries.length || entries.some(([key,value])=>!validKeys.has(key)||(value!==true&&value!==false&&value!==null))) {
      return res.status(400).json({error:'Hay permisos o valores inválidos.'});
    }
    await sql.begin(async tx => {
      for (const [key,allowed] of entries) {
        if (allowed === null) {
          await tx`delete from user_permission_overrides where organization_id=${me.organization_id} and user_id=${body.user_id} and permission_key=${key}`;
        } else {
          await tx`
            insert into user_permission_overrides(organization_id,user_id,permission_key,allowed,updated_by,updated_at)
            values(${me.organization_id},${body.user_id},${key},${allowed},${me.id},now())
            on conflict(organization_id,user_id,permission_key) do update
            set allowed=excluded.allowed,updated_by=excluded.updated_by,updated_at=now()
          `;
        }
      }
    });
    return res.json({ok:true,message:'Permisos individuales guardados.'});
  }
  return res.status(400).json({error:'Tipo de configuración no reconocido.'});
});
