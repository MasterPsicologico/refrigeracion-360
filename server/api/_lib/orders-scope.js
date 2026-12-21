// Política central de lectura para la bandeja unificada.
// El rol global pertenece exclusivamente al owner de la organización.
export function ordersScopeFor(user) {
  if (user?.role === 'owner') return 'platform_global';
  if (user?.role === 'admin') return 'rental_businesses';
  if (user?.role === 'technician') return 'assigned_only';
  return 'none';
}
