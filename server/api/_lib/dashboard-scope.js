// Scope for the non-platform analytics dashboard. It excludes general
// service orders because those are not tied to rental-business memberships.
export function dashboardScopeFor(user){
 if(user?.role==='owner')return 'organization_rentals';
 if(user?.role==='admin')return 'managed_rentals';
 return 'none';
}
