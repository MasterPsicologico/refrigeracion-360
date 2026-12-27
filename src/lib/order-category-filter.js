export function filterOrdersByCategory(orders, category) {
  if (!Array.isArray(orders) || !category) return [];
  if (category === 'all') return orders;
  return orders.filter(order => (order.service_slug || '') === category);
}
