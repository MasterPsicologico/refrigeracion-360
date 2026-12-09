import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, admin, only } from '../_lib/auth.js';

export default handler(async (req, res) => {
  if (!only(req, res, 'GET')) return;
  await ensureSchema();
  const user = await requireUser(req);
  await admin(user);

  const search = typeof req.query?.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query?.limit, 10) || 50));
  const rows = await db()`
    select c.id, c.wa_id, c.customer_name, c.phone_e164, c.status,
      c.assigned_to, c.handoff_required, c.business_id, b.name as business_name,
      c.business_route_status, c.business_route_candidates,
      c.last_message_at, c.last_inbound_at,
      (select m.body from whatsapp_messages m where m.conversation_id=c.id order by m.created_at desc limit 1) as last_message,
      (select count(*)::int from whatsapp_messages m where m.conversation_id=c.id and m.direction='inbound' and m.is_read=false) as unread_count
    from whatsapp_conversations c
    left join business_profiles b on b.id=c.business_id and b.organization_id=c.organization_id
    where c.organization_id = ${user.organization_id}
      and (${search} = '' or c.phone_e164 ilike '%' || ${search} || '%' or coalesce(c.customer_name,'') ilike '%' || ${search} || '%')
    order by c.last_message_at desc nulls last
    limit ${limit}
  `;
  return res.status(200).json({ conversations: rows });
});
