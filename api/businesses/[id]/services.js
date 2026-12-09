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

  if (req.method === 'GET') {
    const services = await sql`
      select id, name, category, description, price, currency, active, created_at, updated_at
      from business_services
      where business_id=${businessId} and organization_id=${user.organization_id}
      order by category, name
    `;
    return res.status(200).json({ services });
  }

  if (!only(req, res, 'POST')) return;
  const body = req.body || {};
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 150) : '';
  const category = typeof body.category === 'string' ? body.category.trim().slice(0, 100) : 'General';
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 3000) : '';
  const currency = typeof body.currency === 'string' && /^[A-Z]{3}$/.test(body.currency) ? body.currency : 'COP';
  let price = null;
  if (body.price !== undefined && body.price !== null && body.price !== '') {
    price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) return res.status(400).json({ error: 'Precio no válido.' });
  }
  if (name.length < 2) return res.status(400).json({ error: 'El servicio necesita un nombre.' });
  const [service] = await sql`
    insert into business_services
      (organization_id, business_id, name, category, description, price, currency)
    values
      (${user.organization_id}, ${businessId}, ${name}, ${category || 'General'},
       ${description}, ${price}, ${currency})
    returning id, name, category, description, price, currency, active, created_at
  `;
  return res.status(201).json({ service });
});
