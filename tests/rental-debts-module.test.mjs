import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL(path,import.meta.url),'utf8');

test('cartera de alquileres conserva alcance por empresa y delega confirmación de pagos',async()=>{
 const parent=await read('../src/components/RentalOperations.jsx');
 const panel=await read('../src/components/rentals/RentalDebtsPanel.jsx');
 assert.ok(parent.includes("import RentalDebtsPanel from './rentals/RentalDebtsPanel.jsx'"));
 assert.match(parent,/<RentalDebtsPanel canManage=\{data\.canManage\}/);
 assert.match(parent,/pendingOrders=\{pendingRentalOrders\}/);
 assert.match(parent,/onReviewPayment=\{order=>\{setPaymentMethod\('cash'\);setSelected\(order\)\}\}/);
 assert.match(panel,/if\(!canManage\)return null/);
 assert.match(parent,/payment_status==='pending'/); // La selección de órdenes pendientes la realiza el padre.
 assert.match(panel,/onReviewPayment\(order\)/);
 assert.match(panel,/businessName/);
 assert.doesNotMatch(panel,/fetch\(|rentalApi|business_id/);
 assert.match(panel,/wa\.me/);
});
