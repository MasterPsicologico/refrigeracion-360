import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL(path,import.meta.url),'utf8');
test('espacio del trabajador mantiene vistas y delega acciones sin consultar la API',async()=>{
 const parent=await read('../src/components/RentalOperations.jsx');
 const panel=await read('../src/components/rentals/RentalWorkerWorkspace.jsx');
 assert.match(parent,/<RentalWorkerWorkspace user=\{user\}/);
 assert.match(parent,/onOpenOrder=\{order=>\{setWorkerPanel\('home'\);setSelected\(order\)\}\}/);
 assert.match(parent,/onRegisterPayment=\{order=>\{setWorkerPanel\('home'\);setSelected\(order\);setPaymentMethod\('cash'\)\}\}/);
 for(const label of ['Mis servicios','Mis recaudos','Mi cuenta','Historial de servicios','Registrar pago'])assert.ok(panel.includes(label));
 assert.match(panel,/if\(data\.canManage\|\|workerPanel==='home'\)return null/);
 assert.doesNotMatch(panel,/fetch\(|rentalApi|business_id/);
});


test('la agenda del trabajador reserva espacio lateral para centrar también el primer y último día del mes',async()=>{
 const css=await read('../src/components/RentalOperations.css');
 const parent=await read('../src/components/RentalOperations.jsx');
 assert.match(css,/\.rental-worker-calendar-strip\{[^}]*padding:2px max\(2px,calc\(50% - 29\.5px\)\) 8px;scroll-padding-inline:50%/);
 assert.match(parent,/const centerWorkerSelectedDay=\(\)=>/);
 assert.match(parent,/setCalendarDate\(localDateKey\(new Date\(\)\)\)/);
});

test('el panel del trabajador muestra sus ganancias calculadas por comisión',async()=>{const parent=await read('../src/components/RentalOperations.jsx');const panel=await read('../src/components/rentals/RentalWorkerWorkspace.jsx');assert.match(parent,/earningsPaid/);assert.match(parent,/worker_commission_percent/);assert.match(panel,/Mi ganancia confirmada/);assert.match(panel,/Tu ganancia estimada/)});


test('el inicio del trabajador muestra cuatro métricas propias y permite recuperar todos sus servicios activos',async()=>{
 const parent=await read('../src/components/RentalOperations.jsx');
 const panel=await read('../src/components/rentals/RentalWorkerWorkspace.jsx');
 assert.match(parent,/rental-worker-stats/);
 assert.match(parent,/Mis servicios activos/);
 assert.match(parent,/Entregas pendientes/);
 assert.match(parent,/Recogidas pendientes/);
 assert.match(parent,/Mi ganancia confirmada/);
 assert.match(parent,/onClick=\{\(\)=>setWorkerPanel\('services'\)\}/);
 assert.match(parent,/workerDeliveriesPending/);
 assert.match(parent,/workerPickupsPending/);
 assert.match(panel,/workerOpenTasks\\.filter\\(task=>task\\.kind!=='pickup'\\)\\.map/);
 assert.match(panel,/onRefresh=\(\)=>\{\}/);
 assert.match(panel,/Actualizar mis servicios/);
});
