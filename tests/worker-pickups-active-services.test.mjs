import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const operations=readFileSync(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');
const workspace=readFileSync(new URL('../src/components/rentals/RentalWorkerWorkspace.jsx',import.meta.url),'utf8');
test('worker pending pickups include only actionable pickup statuses',()=>{
 assert.match(operations,/workerPickupTasks=useMemo\(\(\)=>workerOpenTasks\.filter\(\(\{order,kind\}\)=>kind==='pickup'&&\['delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived'\]\.includes\(order\.status\)\)/);
 assert.match(operations,/workerPickupsPending=workerPickupTasks\.length/);
});
test('worker services workspace separates pending pickups, active services and history',()=>{
 assert.match(workspace,/Recogidas pendientes/);
 assert.match(workspace,/Servicios activos/);
 assert.match(workspace,/Historial de servicios/);
 assert.match(workspace,/workerPickupTasks\.map/);
 assert.match(workspace,/workerOpenTasks\.filter\(task=>task\.kind!=='pickup'\)/);
 assert.match(workspace,/visibleHistoryTasks\.map/);
});
test('worker can reopen an active service or pending pickup from its expediente',()=>{
 assert.match(workspace,/onClick=\{\(\)=>onOpenOrder\(order\)\}/);
 assert.match(workspace,/Pedidos de entrega o alquiler que siguen en curso/);
});

test('worker does not count a pickup as pending when its machine is already available in inventory',()=>{
 assert.match(operations,/const machineStatusById=useMemo\(\(\)=>new Map\(\(data\.machines\|\|\[\]\)\.map\(machine=>\[machine\.id,machine\.status\]\)\),\[data\.machines\]\)/);
 assert.match(operations,/pickupAlreadyReturned=isPickup&&machineStatusById\.get\(order\.machine_id\)==='available'/);
 assert.match(operations,/pickup_resolved_by_inventory:true/);
 assert.match(workspace,/Inventario confirma que la lavadora ya está disponible/);
});

test('worker service history renders ten cards per page with pagination controls',()=>{
 assert.match(workspace,/workerHistoryTasks\.slice\(\(safeHistoryPage-1\)\*10,safeHistoryPage\*10\)/);
 assert.match(workspace,/Paginación del historial/);
});
test('manager order calendar renders ten cards per page',()=>{
 assert.match(operations,/ordersForSelectedDate\.slice\(\(ordersPage-1\)\*10,ordersPage\*10\)/);
 assert.match(operations,/Paginación de pedidos/);
});

test('manager pagination declares selected-date orders before deriving the visible page',()=>{
 const dateOrders=operations.indexOf('const ordersForSelectedDate=useMemo');
 const paginatedOrders=operations.indexOf('const ordersForSelectedDatePage=useMemo');
 assert.ok(dateOrders>=0&&paginatedOrders>dateOrders,'selected-date orders must be initialized before pagination reads them');
});

test('delivery and pickup are preserved as separate worker tasks when assigned to the same person',()=>{ assert.match(operations,/if\(isDelivery\)tasks\.push/); assert.match(operations,/if\(isPickup\)tasks\.push/); });
test('cancelled assignments remain eligible for worker history',()=>{ assert.match(operations,/pickupStatuses=\['delivered',[^;]*'cancelled'\]/); assert.match(operations,/deliveryStatuses=\['received',[^;]*'cancelled'\]/); });
test('worker history supports server pagination beyond the first 250 records',()=>{ assert.match(operations,/loadMoreWorkerHistory=async/); assert.match(operations,/&offset=\x27\+offset/); assert.match(operations,/hasMoreHistory=\{Boolean\(data\.hasMoreOrders\)\}/); });
test('server denies workers permission to create internal rentals through POST',async()=>{ const api=await read('../server/api/rentals/index.js'); assert.match(api,/if\(!canManage\)return res\.status\(403\)\.json\(\{error:'Solo el dueño o administrador puede crear alquileres/); });
