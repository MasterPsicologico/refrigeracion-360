import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

test('el panel de administración inicia sin categoría y no monta tarjetas hasta consultar', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /\[serviceFilter,setServiceFilter\]=useState\(''\)/);
  assert.match(app, /<option value="">Sin consulta<\/option>/);
  assert.match(app, /\{serviceFilter\?<Orders orders=\{legacyFiltered\}/);
  assert.match(app, /Selecciona una categoría para mostrar sus órdenes/);
});
