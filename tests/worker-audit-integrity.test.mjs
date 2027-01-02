import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL(path,import.meta.url),'utf8');

test('el historial del trabajador admite cargar páginas posteriores desde el servidor',async()=>{
 const api=await read('../server/api/rentals/index.js');
 const parent=await read('../src/components/RentalOperations.jsx');
 const panel=await read('../src/components/rentals/RentalWorkerWorkspace.jsx');
 assert.match(api,/orderOffset=Math\.max\(0,Math\.min\(1000000,Number\.parseInt\(req\.query\?\.offset\|\|'0',10\)\|\|0\)\)/);
 assert.match(api,/r\.status not in \('available','collected','inspected'\)/);
 assert.match(api,/limit 250 offset \$\{orderOffset\}/);
 assert.match(parent,/const loadMoreWorkerHistory=async\(\)=>/);
 assert.match(parent,/&offset='\+offset/);
 assert.match(parent,/hasMoreHistory=\{Boolean\(data\.hasMoreOrders\)\}/);
 assert.match(panel,/onClick=\{onLoadMoreHistory\}/);
});

test('entrega y recogida del mismo trabajador se conservan como tareas separadas',async()=>{
 const parent=await read('../src/components/RentalOperations.jsx');
 assert.match(parent,/if\(isDelivery\)tasks\.push/);
 assert.match(parent,/if\(isPickup\)tasks\.push/);
 assert.doesNotMatch(parent,/if\(isPickup\)return \[\{order:taskOrder/);
 assert.match(parent,/pickupStatuses=\[[^\]]*'cancelled'\]/);
});

test('la administración conserva permisos exclusivos para crear alquileres internos',async()=>{
 const api=await read('../server/api/rentals/index.js');
 assert.match(api,/if\(!canManage\)return res\.status\(403\)\.json\(\{error:'Solo la administración puede crear alquileres internos/);
});

test('el panel diferencia cobros confirmados de comisiones efectivamente liquidadas',async()=>{
 const panel=await read('../src/components/rentals/RentalWorkerWorkspace.jsx');
 assert.match(panel,/Comisión calculada sobre cobros confirmados/);
 assert.match(panel,/no equivale a comisión liquidada al trabajador/);
 assert.match(panel,/Comisión estimada de alquileres por cobrar/);
});
