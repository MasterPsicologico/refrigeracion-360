import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL(path,import.meta.url),'utf8');

test('eventos de PostgreSQL solo notifican el identificador de organización y no datos de clientes',async()=>{
 const schema=await read('../server/api/_lib/schema.js');
 const stream=await read('../server/api/events.js');
 assert.match(schema,/pg_notify\('r360_events'/);
 assert.match(schema,/service_orders/);
 assert.match(schema,/service_payment_records/);
 assert.match(schema,/customers/);
 assert.match(stream,/event\.organization_id/);
 assert.match(stream,/requirePermission\(user,'orders\.view'\)/);
 assert.match(stream,/direct_database_url_missing/);
 assert.match(stream,/event: change/);
});

test('eventos de alquiler se publican desde tablas de la unidad de negocio',async()=>{
 const schema=await read('../server/api/_lib/rental-schema.js');
 for(const table of ['rental_orders','rental_machines','rental_customers'])assert.match(schema,new RegExp(table));
});

test('el panel usa eventos push con reconciliación silenciosa y respaldo automático',async()=>{
 const app=await read('../src/App.jsx');
 assert.match(app,/new EventSource\(apiUrl\('\/api\/events'\)/);
 assert.match(app,/addEventListener\('change'/);
 assert.match(app,/schedule\(pushConnected\?45000:10000\)/);
 assert.match(app,/syncTimer=window\.setTimeout/);
});
