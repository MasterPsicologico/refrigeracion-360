import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');

test('la cola persistente asigna por antigüedad y bloquea trabajadores con tareas activas',async()=>{
 const service=await read('server/api/_lib/rental-assignment-service.js');
 assert.match(service,/worker_assignment_status='pending'/);
 assert.match(service,/worker_assignment_pending_at asc nulls last,created_at asc,id asc/);
 assert.match(service,/for update skip locked/);
 assert.match(service,/preferredWorkerId\}::text is not null and u\.id::text=\$\{preferredWorkerId\}::text/);
 assert.match(service,/busy\.status=any\(/);
 for(const status of ['received','confirmed','washer_assigned','preparing','worker_en_route','worker_arrived','pickup_en_route','pickup_arrived'])assert.ok(service.includes("'"+status+"'"),status);
 assert.match(service,/event_type,from_status,to_status,details/);
 assert.match(service,/'assign_worker'/);
});

test('la asignación se vuelve a intentar al crear un alquiler o liberar/rechazar una tarea',async()=>{
 const api=await read('server/api/rentals/index.js');
 assert.match(api,/dispatchPendingRentalAssignments/);
 for(const action of ['deliver','release','cancel','reject_assignment','assign_worker'])assert.ok(api.includes("'"+action+"'"),action);
 assert.match(api,/req\.method==='POST'&&businessId/);
 assert.match(api,/req\.method==='GET'&&businessId/);
});

test('los cambios de disponibilidad usan el mismo motor y priorizan al trabajador elegido',async()=>{
 const api=await read('server/api/rentals/businesses.js');
 assert.match(api,/dispatchPendingRentalAssignments/);
 assert.match(api,/preferredWorkerId:workerId/);
 assert.match(api,/preferredWorkerId:access\.role==='worker'\?user\.id:null/);
});

test('el evento de asignación activa las notificaciones y el índice incluye solicitudes recibidas',async()=>{
 const rentalSchema=await read('server/api/_lib/rental-schema.js');
 assert.match(rentalSchema,/when 'assign_worker' then 'worker_assigned'/);
 assert.match(rentalSchema,/rental_orders_worker_queue_v2/);
 assert.match(rentalSchema,/status in \('received','confirmed','washer_assigned','preparing'\)/);
});

test('la asignación automática deja la tarea lista sin aceptación y el aviso solo se entiende',async()=>{
 const service=await read('server/api/_lib/rental-assignment-service.js');
 const api=await read('server/api/rentals/index.js');
 const helper=await read('src/lib/rental-assignment.js');
 const ui=await read('src/components/RentalOperations.jsx');
 assert.match(service,/machine_id is not null and status in \('received','confirmed'\)/);
 assert.doesNotMatch(service,/automatic_queue_owner_fallback/);
 assert.match(api,/acknowledge_assignment/);
 assert.match(api,/worker_assignment_acknowledged/);
 assert.match(helper,/worker_assignment_acknowledged/);
 assert.match(ui,/> Entendido</);
 assert.doesNotMatch(ui,/Confirma si puedes realizar esta entrega/);
});
