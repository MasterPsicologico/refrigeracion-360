import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardScopeFor} from '../server/api/_lib/dashboard-scope.js';

test('el propietario de organización consulta alquileres de su organización',()=>{
 assert.equal(dashboardScopeFor({role:'owner'}),'organization_rentals');
});
test('el administrador consulta empresas con membresía administrativa',()=>{
 assert.equal(dashboardScopeFor({role:'admin'}),'managed_rentals');
});
test('los roles sin acceso administrativo no reciben estadísticas',()=>{
 assert.equal(dashboardScopeFor({role:'technician'}),'none');
 assert.equal(dashboardScopeFor({role:'customer'}),'none');
 assert.equal(dashboardScopeFor(null),'none');
});
