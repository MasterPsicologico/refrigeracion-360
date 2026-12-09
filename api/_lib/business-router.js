function normalize(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

export async function resolveBusiness(sql, organizationId, message, currentBusinessId = null) {
  const text = normalize(message);
  const businesses = await sql`
    select id, name, slug, industry, routing_keywords
    from business_profiles
    where organization_id=${organizationId} and is_active=true
    order by name
  `;
  if (!businesses.length) return { business: null, reason: 'no_active_businesses', candidates: [] };

  const wantsMenu = /^(menu|inicio|volver|cambiar negocio|otro negocio|0)$/.test(text);
  if (wantsMenu) return { business: null, reason: 'menu_requested', candidates: businesses };
  if (/^\d{1,2}$/.test(text)) {
    const choice = businesses[Number(text) - 1];
    if (choice) return { business: choice, reason: 'menu_selection', candidates: [choice] };
  }
  if (businesses.length === 1 && !currentBusinessId) {
    return { business: businesses[0], reason: 'single_business_default', candidates: [businesses[0]] };
  }

  if (currentBusinessId) {
    const current = businesses.find(item => item.id === currentBusinessId);
    if (current) {
      const explicit = businesses.filter(item => item.id !== current.id && (
        text.includes(normalize(item.name)) ||
        text.includes(normalize(item.slug).replace(/-/g, ' ')) ||
        text.includes(normalize(item.industry)) ||
        (item.routing_keywords || []).some(keyword => keyword && text.includes(normalize(keyword)))
      ));
      if (explicit.length === 1) return { business: explicit[0], reason: 'explicit_switch', candidates: explicit };
      if (!explicit.length) return { business: current, reason: 'conversation_context', candidates: [current] };
      return { business: null, reason: 'ambiguous_switch', candidates: explicit };
    }
  }

  const scored = businesses.map(item => {
    const terms = [item.name, item.slug.replace(/-/g, ' '), item.industry, ...(item.routing_keywords || [])]
      .map(normalize).filter(term => term.length >= 3);
    const matches = [...new Set(terms.filter(term => text.includes(term)))];
    return { business: item, score: matches.reduce((sum, term) => sum + (term === normalize(item.name) ? 5 : term.length >= 7 ? 3 : 1), 0), matches };
  }).filter(item => item.score > 0).sort((a,b) => b.score - a.score);

  if (!scored.length) return { business: null, reason: 'no_match', candidates: businesses };
  if (scored.length > 1 && scored[0].score === scored[1].score) {
    return { business: null, reason: 'ambiguous', candidates: scored.filter(item => item.score === scored[0].score).map(item => item.business) };
  }
  return { business: scored[0].business, reason: 'keyword_match', candidates: [scored[0].business] };
}

export function buildBusinessMenu(businesses) {
  return businesses.map((business, index) => (index + 1) + '. ' + business.name).join('\n');
}
