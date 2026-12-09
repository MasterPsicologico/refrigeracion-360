import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, admin, only } from '../_lib/auth.js';

export default handler(async (req, res) => {
  await ensureSchema();
  const user = await requireUser(req);
  await admin(user);
  const sql = db();
  const id = req.query?.id;

  if (req.method === 'GET') {
    const [business] = await sql`
      select id, name, slug, industry, description, greeting, fallback_message,
        routing_keywords, is_active, created_at, updated_at
      from business_profiles
      where id=${id} and organization_id=${user.organization_id}
    `;
    if (!business) return res.status(404).json({ error: 'Negocio no encontrado.' });
    return res.status(200).json({ business });
  }

  if (!only(req, res, 'PATCH')) return;
  const body = req.body || {};
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : null;
  if (name !== null && name.length < 2) return res.status(400).json({ error: 'Nombre no válido.' });
  const industry = typeof body.industry === 'string' ? body.industry.trim().slice(0, 100) : null;
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 3000) : null;
  const greeting = typeof body.greeting === 'string' ? body.greeting.trim().slice(0, 1000) : null;
  const fallback = typeof body.fallback_message === 'string' ? body.fallback_message.trim().slice(0, 1000) : null;
  const keywords = Array.isArray(body.routing_keywords)
    ? body.routing_keywords.filter(x => typeof x === 'string').map(x => x.trim().toLowerCase()).filter(Boolean).slice(0, 50)
    : null;
  const active = typeof body.is_active === 'boolean' ? body.is_active : null;

  const [business] = await sql`
    update business_profiles set
      name=coalesce(${name}, name),
      industry=coalesce(${industry}, industry),
      description=coalesce(${description}, description),
      greeting=coalesce(${greeting}, greeting),
      fallback_message=coalesce(${fallback}, fallback_message),
      routing_keywords=coalesce(${keywords}, routing_keywords),
      is_active=coalesce(${active}, is_active),
      updated_at=now()
    where id=${id} and organization_id=${user.organization_id}
    returning id, name, slug, industry, description, greeting, fallback_message,
      routing_keywords, is_active, updated_at
  `;
  if (!business) return res.status(404).json({ error: 'Negocio no encontrado.' });
  return res.status(200).json({ business });
});
