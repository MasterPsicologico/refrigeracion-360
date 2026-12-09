import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, admin, only } from '../_lib/auth.js';

function slugify(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
}

export default handler(async (req, res) => {
  await ensureSchema();
  const user = await requireUser(req);
  await admin(user);
  const sql = db();

  if (req.method === 'GET') {
    const rows = await sql`
      select b.id, b.name, b.slug, b.industry, b.description, b.greeting,
        b.fallback_message, b.routing_keywords, b.is_active, b.created_at,
        (select count(*)::int from business_services s where s.business_id=b.id and s.active=true) as services_count,
        (select count(*)::int from business_knowledge k where k.business_id=b.id and k.status='active') as knowledge_count
      from business_profiles b
      where b.organization_id=${user.organization_id}
      order by b.created_at asc
    `;
    return res.status(200).json({ businesses: rows });
  }

  if (!only(req, res, 'POST')) return;
  const body = req.body || {};
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
  const industry = typeof body.industry === 'string' ? body.industry.trim().slice(0, 100) : 'general';
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 3000) : '';
  if (name.length < 2) return res.status(400).json({ error: 'El nombre del negocio debe tener al menos 2 caracteres.' });
  const baseSlug = slugify(body.slug || name) || 'negocio';
  const slug = baseSlug + '-' + Math.random().toString(36).slice(2, 7);
  const keywords = Array.isArray(body.routing_keywords)
    ? body.routing_keywords.filter(x => typeof x === 'string').map(x => x.trim().toLowerCase()).filter(Boolean).slice(0, 50)
    : [];
  const [business] = await sql`
    insert into business_profiles
      (organization_id, name, slug, industry, description, greeting, routing_keywords)
    values
      (${user.organization_id}, ${name}, ${slug}, ${industry || 'general'}, ${description},
       ${typeof body.greeting === 'string' ? body.greeting.trim().slice(0, 1000) : ''},
       ${keywords})
    returning id, name, slug, industry, description, greeting, routing_keywords, is_active, created_at
  `;
  return res.status(201).json({ business });
});
