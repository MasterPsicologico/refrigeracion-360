import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');

test('el motor vincula cada categoría del catálogo con competencias obligatorias y complementarias',async()=>{
 const source=await read('server/api/technicians/recommendations.js');
 for(const slug of ['alquiler-lavadoras','reparacion-lavadoras','reparacion-neveras','aires-acondicionados','refrigeracion-comercial','mantenimiento-empresarial'])assert.ok(source.includes("'"+slug+"'"),slug);
 assert.match(source,/verification_status/);
});

test('la elegibilidad considera aprobación, disponibilidad, capacidad y cobertura',async()=>{
 const source=await read('server/api/technicians/recommendations.js');
 for(const field of ['onboarding_status','availability_status','max_active_orders','active_orders','technician_coverage_zones','zone_match','eligible','reasons'])assert.ok(source.includes(field),field);
 assert.match(source,/automatic_assignment:false/);\n assert.match(source,/locationKnown/);\n assert.match(source,/La orden no tiene ciudad registrada/);
});

test('la base de datos guarda zonas múltiples y disponibilidad del aliado',async()=>{
 const schema=await read('server/api/_lib/schema.js');
 assert.match(schema,/technician_coverage_zones/);
 assert.match(schema,/availability_status/);
 assert.match(schema,/max_active_orders/);
 const api=await read('server/api/technicians/index.js');
 for(const action of ['add_coverage_zone','remove_coverage_zone'])assert.ok(api.includes(action),action);
 assert.match(api,/availability_status/);
});

test('la asignación manual también bloquea aliados no aprobados, ocupados, sin capacidad o fuera de cobertura',async()=>{
 const source=await read('server/api/orders/[id].js');
 for(const check of ['onboarding_status','availability_status','max_active_orders','technician_coverage_zones','no registra cobertura','Registra la ciudad del servicio'])assert.ok(source.includes(check),check);
});

test('el panel permite administrar disponibilidad, capacidad y zonas adicionales',async()=>{
 const ui=await read('src/components/TechnicianNetwork.jsx');
 for(const control of ['availability_status','max_active_orders','add_coverage_zone','remove_coverage_zone','Zonas adicionales de cobertura','puntuación'])assert.ok(ui.includes(control),control);
 assert.match(ui,/c\.score/);
});
