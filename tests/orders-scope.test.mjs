import test from 'node:test';
import assert from 'node:assert/strict';
import { ordersScopeFor } from '../server/api/_lib/orders-scope.js';

test('solo owner recibe alcance global de plataforma', () => {
  assert.equal(ordersScopeFor({ role: 'owner' }), 'platform_global');
  assert.notEqual(ordersScopeFor({ role: 'admin' }), 'platform_global');
  assert.notEqual(ordersScopeFor({ role: 'technician' }), 'platform_global');
});

test('administrador queda limitado a sus negocios con membresía', () => {
  assert.equal(ordersScopeFor({ role: 'admin' }), 'rental_businesses');
});

test('trabajador solo recibe órdenes asignadas', () => {
  assert.equal(ordersScopeFor({ role: 'technician' }), 'assigned_only');
});

test('roles sin alcance operativo no reciben órdenes', () => {
  assert.equal(ordersScopeFor({ role: 'customer' }), 'none');
  assert.equal(ordersScopeFor(null), 'none');
});
