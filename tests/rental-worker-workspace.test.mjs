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
