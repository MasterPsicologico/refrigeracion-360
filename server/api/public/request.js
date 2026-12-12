import { createHash, randomBytes } from 'node:crypto';
import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, only } from '../_lib/auth.js';

const hash = value => createHash('sha256').update(value).digest('hex');
export default handler(async (req, res) => {
  if (!only(req, res, 'POST')) return;
  await ensureSchema();
  const { customer_name, phone, address, city, equipment, service_type, description, service_slug, source_page } = req.body || {};
  const clean = (value,max=1200) => typeof value === 'string' ? value.trim().slice(0,max) : '';
  const name = clean(customer_name), contact = clean(phone), place = clean(address), town = clean(city,120), slug = clean(service_slug,80);
  const device = clean(equipment), kind = clean(service_type) || 'Reparación', problem = clean(description);
  if (name.length < 2 || contact.length < 6 || place.length < 5 || (slug && town.length < 2) || device.length < 2 || kind.length < 3 || problem.length < 10) {
    return res.status(400).json({ error: 'Revisa los datos: completa nombre, contacto, ciudad, dirección, equipo y una descripción de al menos 10 caracteres.' });
  }
  if ([name, contact, place, device, problem].some(v => v.length > 1200)) {
    return res.status(400).json({ error: 'Uno de los campos supera el límite permitido.' });
  }
  const [organization] = await db()`select id from organizations order by created_at asc limit 1`;
  if (!organization) return res.status(503).json({ error: 'El sistema aún no está configurado. Inténtalo más tarde.' });
  const [service] = slug ? await db()`select id,slug,name,equipment,service_type from service_catalog where organization_id=${organization.id} and slug=${slug} and active=true and archived=false and landing_enabled=true` : [null];
  if (slug && !service) return res.status(409).json({ error: 'Este servicio no está disponible para nuevas solicitudes.' });
  const token = randomBytes(32).toString('base64url');
  const [order] = await db()`
    insert into service_orders
      (organization_id, customer_name, phone, address, city, equipment, service_type, description, service_id, service_slug, source_page, quoted_amount, status, tracking_token_hash)
    values
      (${organization.id}, ${name}, ${contact}, ${place}, ${town}, ${service?.equipment || device}, ${service?.service_type || kind}, ${problem}, ${service?.id || null}, ${service?.slug || null}, ${clean(source_page,160) || null}, 0, 'Pendiente', ${hash(token)})
    returning id, status, created_at
  `;
  await db()`insert into order_history(order_id, changed_by, status, event_type, details) values(${order.id}, null, 'Pendiente', 'created', ${db().json({source:'public',service_slug:service?.slug||null,service_name:service?.name||null,source_page:clean(source_page,160)||null})})`;
  res.status(201).json({ request: { id: order.id, code: 'R360-' + order.id.slice(0, 8).toUpperCase(), status: order.status, created_at: order.created_at }, tracking_token: token });
});
