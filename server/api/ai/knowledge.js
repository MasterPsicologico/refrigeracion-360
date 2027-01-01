import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, admin } from '../_lib/auth.js';
import {requirePlatformSuperAdmin} from '../_lib/platform-access.js';

export default handler(async (req, res) => {
  if (!['GET','POST','PATCH'].includes(req.method)) {
    res.setHeader('Allow','GET, POST, PATCH');
    return res.status(405).json({ error:'Método no permitido.' });
  }
  await ensureSchema();
  const user = await requireUser(req);
  await requirePlatformSuperAdmin(user);
  const sql = db();

  if (req.method === 'GET') {
    const rows = await sql`select id,service_slug,category,title,content,approval_status,active,
      created_at,updated_at,approved_at
      from ai_knowledge_entries
      where organization_id=${user.organization_id}
      order by updated_at desc limit 100`;
    return res.status(200).json({ entries:rows });
  }

  if (req.method === 'POST') {
    const body = req.body || {};
    const title = typeof body.title === 'string' ? body.title.trim().slice(0,160) : '';
    const content = typeof body.content === 'string' ? body.content.trim().slice(0,8000) : '';
    const category = typeof body.category === 'string' ? body.category.trim().slice(0,80) : 'general';
    const serviceSlug = typeof body.service_slug === 'string' ? body.service_slug.trim().slice(0,80) : null;
    if (!title || !content) return res.status(400).json({ error:'Título y contenido son obligatorios.' });
    if (serviceSlug) {
      const [service] = await sql`select slug from service_catalog
        where organization_id=${user.organization_id} and slug=${serviceSlug} and active=true and archived=false`;
      if (!service) return res.status(400).json({ error:'La categoría de servicio no existe o está inactiva.' });
    }
    const [entry] = await sql`insert into ai_knowledge_entries
      (organization_id,service_slug,category,title,content,approval_status,active,created_by)
      values(${user.organization_id},${serviceSlug},${category || 'general'},${title},${content},'pending',true,${user.id})
      returning id,service_slug,category,title,content,approval_status,active,created_at`;
    return res.status(201).json({ entry, message:'Conocimiento guardado como pendiente de aprobación. La IA aún no lo utilizará.' });
  }

  const body = req.body || {};
  const id = typeof body.id === 'string' ? body.id : '';
  const action = body.action;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !['approve','reject','deactivate','activate'].includes(action)) {
    return res.status(400).json({ error:'Identificador o acción no válidos.' });
  }
  const approval = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : null;
  const active = action === 'deactivate' ? false : action === 'activate' ? true : null;
  const [entry] = await sql`update ai_knowledge_entries set
    approval_status=coalesce(${approval},approval_status),
    active=coalesce(${active},active),
    approved_by=case when ${action}='approve' then ${user.id}::uuid else approved_by end,
    approved_at=case when ${action}='approve' then now() else approved_at end,
    updated_at=now()
    where id=${id} and organization_id=${user.organization_id}
    returning id,service_slug,category,title,content,approval_status,active,approved_at,updated_at`;
  if (!entry) return res.status(404).json({ error:'Entrada de conocimiento no encontrada.' });
  return res.status(200).json({ entry, message:action==='approve'?'Conocimiento aprobado y disponible para la IA.':'Estado del conocimiento actualizado.' });
});
