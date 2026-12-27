import test from 'node:test';
import assert from 'node:assert/strict';
import { filterOrdersByCategory } from '../src/lib/order-category-filter.js';

const orders = [
  { id: 'r1', service_slug: 'alquiler-lavadoras' },
  { id: 's1', service_slug: 'reparacion-neveras' },
  { id: 's2', service_slug: 'reparacion-neveras' },
];

test('la categoría en blanco no muestra órdenes', () => {
  assert.deepEqual(filterOrdersByCategory(orders, ''), []);
});

test('la categoría no seleccionada no muestra órdenes', () => {
  assert.deepEqual(filterOrdersByCategory(orders, null), []);
});

test('consultar todas las categorías requiere selección explícita', () => {
  assert.deepEqual(filterOrdersByCategory(orders, 'all'), orders);
});

test('consultar una categoría muestra únicamente sus órdenes', () => {
  assert.deepEqual(filterOrdersByCategory(orders, 'reparacion-neveras'), orders.slice(1));
});
