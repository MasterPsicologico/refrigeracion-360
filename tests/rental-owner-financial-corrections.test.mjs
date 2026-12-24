import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read=path=>readFile(new URL(path,import.meta.url),'utf8');

test('eliminar una tarjeta revierte el recaudo pagado y conserva auditoría',async()=>{
 const api=await read('../server/api/rentals/index.js');
 const analytics=await read('../server/api/rentals/analytics.js');
 assert.match(api,/payment_status=case when payment_status='paid' then 'refunded' else payment_status end/);
 assert.match(api,/event_type='payment_reversed'/);
 assert.match(api,/payment_reversed:result\.paymentReversed/);
 assert.match(analytics,/o\.payment_status==='paid'/);
});

test('el dueño puede corregir precio y fecha incluso en servicios finalizados',async()=>{
 const api=await read('../server/api/rentals/index.js');
 const ui=await read('../src/components/RentalOperations.jsx');
 assert.match(api,/if\(action==='adjust_financials'\)/);
 assert.match(api,/if\(!canManage\)return res\.status\(403\)/);
 assert.match(api,/old_amount: Number\(locked\.amount\)|old_amount:Number\(locked\.amount\)/);
 assert.match(api,/event_type='owner_financial_correction'/);
 assert.match(ui,/Corregir precio y fecha/);
 assert.match(ui,/action:'adjust_financials'/);
 assert.match(ui,/type="datetime-local"/);
});

test('eliminar un cliente archiva sus servicios cerrados y revierte sus recaudos',async()=>{
 const api=await read('../server/api/rentals/customers.js');
 const schema=await read('../server/api/_lib/rental-schema.js');
 const ui=await read('../src/components/RentalCustomerBook.jsx');
 assert.match(schema,/add column if not exists archived_at timestamptz/);
 assert.match(api,/body\.action==='delete'/);
 assert.match(api,/payment_status=case when payment_status='paid' then 'refunded' else payment_status end/);
 assert.match(api,/payment_reversed/);
 assert.match(api,/servicio\(s\) todavía activos/);
 assert.match(ui,/Eliminar cliente y servicios/);
});

test('el cuaderno no suma servicios reembolsados en su valor acumulado',async()=>{
 const ui=await read('../src/components/RentalCustomerBook.jsx');
 assert.match(ui,/payment_status!=='refunded'/);
});
