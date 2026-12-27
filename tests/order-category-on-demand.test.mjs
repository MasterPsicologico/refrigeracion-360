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

test('el documento entrega una pantalla de inicio visible antes de descargar React', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="root"><div class="startup-screen"/);
  assert.match(html, /Preparando tu espacio de trabajo/);
  assert.match(html, /Conectando de forma segura/);
});

test('la validación de sesión conserva un estado de espera seguro y descriptivo', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /if\(!authChecked\)return <div className="startup-screen"/);
  assert.match(app, /Verificando tu sesión de forma segura/);
  assert.match(app, /if\(!user\)return/);
});
