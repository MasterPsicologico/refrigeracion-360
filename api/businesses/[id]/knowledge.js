import { db } from '../../_lib/db.js';
import { ensureSchema } from '../../_lib/schema.js';
import { handler, requireUser, admin, only } from '../../_lib/auth.js';

export default handler(async (req, res) => {
  await ensureSchema();
  const user = await requireUser(req);
  await admin(user);
  const sql = db();
  const businessId = req.query?.id;
  const [business] = await sql`
    select id from business_profiles
    where id=${businessId} and organization_id=${user.organization_id}
  `;
  if (!business) return res.status(404).json({ error: 'Negocio no encontrado.' });

  if (req.method === 'DELETE') {
    const documentId = typeof req.query?.document_id === 'string' ? req.query.document_id : '';
    const [archived] = await sql`
      update business_knowledge set status='archived', updated_at=now()
      where id=${documentId} and business_id=${businessId}
        and organization_id=${user.organization_id} and status <> 'archived'
      returning id
    `;
    if (!archived) return res.status(404).json({ error: 'Documento no encontrado.' });
    return res.status(200).json({ archived: true });
  }

  if (req.method === 'GET') {
    const rows = await sql`
      select id, title, category, source_name, status, created_at, updated_at,
        length(content)::int as content_length
      from business_knowledge
      where business_id=${businessId} and organization_id=${user.organization_id} and status <> 'archived'
      order by updated_at desc
    `;
    return res.status(200).json({ documents: rows });
  }

  if (!only(req, res, 'POST')) return;
  const body = req.body || {};
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 180) : '';
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  const category = typeof body.category === 'string' ? body.category.trim().slice(0, 100) : 'General';
  const sourceName = typeof body.source_name === 'string' ? body.source_name.trim().slice(0, 255) : null;
  if (title.length < 2 || content.length < 20) {
    return res.status(400).json({ error: 'Indica un título y contenido de al menos 20 caracteres.' });
  }
  if (content.length > 200000) {
    return res.status(413).json({ error: 'El texto supera el límite de 200.000 caracteres por documento.' });
  }
  const [document] = await sql`
    insert into business_knowledge
      (organization_id, business_id, title, category, content, source_name, created_by)
    values
      (${user.organization_id}, ${businessId}, ${title}, ${category || 'General'},
       ${content}, ${sourceName}, ${user.id})
    returning id, title, category, source_name, status, created_at
  `;
  return res.status(201).json({ document });
});
