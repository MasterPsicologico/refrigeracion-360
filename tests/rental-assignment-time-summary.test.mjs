import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const jsx=readFileSync(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/components/RentalOperations.css',import.meta.url),'utf8');

test('las tarjetas de asignación presentan entrega y recogida como bloques visuales separados',()=>{
 assert.match(jsx,/rental-worker-rental-summary/);
 assert.match(jsx,/rental-worker-time-card delivery/);
 assert.match(jsx,/rental-worker-time-card pickup/);
 assert.match(jsx,/toLocaleTimeString\('es-CO'/);
 assert.match(jsx,/toLocaleDateString\('es-CO'/);
});

test('el resumen conserva duración y valor y se adapta a pantallas móviles',()=>{
 assert.match(jsx,/Tiempo de alquiler/);
 assert.match(jsx,/Valor del servicio/);
 assert.match(css,/\.rental-worker-time-panels\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(css,/@media\(max-width:520px\)/);
});
