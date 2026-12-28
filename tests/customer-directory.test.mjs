import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL(path,import.meta.url),'utf8');

test('directorio de clientes exige propietario o administrador y limita datos por organización',async()=>{
 const api=await read('../server/api/customers/index.js');
 assert.match(api,/\['owner','admin'\]\.includes\(me\.role\)/);
 assert.match(api,/organization_id=\$\{me\.organization_id\}/);
 assert.match(api,/orders\.view/);
 assert.match(api,/orders\.create/);
});

test('las órdenes registradas reutilizan o crean el cliente y guardan la relación customer_id',async()=>{
 const api=await read('../server/api/orders/index.js');
 assert.match(api,/insert into customers\(organization_id,full_name,phone_e164,address,city,source\)/);
 assert.match(api,/on conflict\(organization_id,phone_e164\)/);
 assert.match(api,/organization_id,customer_id,customer_name,phone,address,city/);
});

test('la búsqueda del Cuaderno Digital se dispara al escribir y los contactos tienen accesos directos',async()=>{
 const book=await read('../src/components/CustomerBook.jsx');
 assert.match(book,/setTimeout/);
 assert.match(book,/customers\?q=/);
 assert.match(book,/href=\{'tel:'/);
 assert.match(book,/https:\/\/wa\.me\//);
});

test('el alta rápida autocompleta cliente recurrente y permite reutilizar el último servicio',async()=>{
 const quick=await read('../src/components/QuickOrderModal.jsx');
 assert.match(quick,/setSelected\(customer\)/);
 assert.match(quick,/customer\.last_service/);
 assert.match(quick,/Repetir datos del último servicio/);
 assert.match(quick,/Confirmar y crear servicio/);
});

test('la sincronización del panel es automática, silenciosa y respeta pestañas en segundo plano',async()=>{
 const app=await read('../src/App.jsx');
 assert.match(app,/schedule\(10000\)/);
 assert.match(app,/document\.visibilityState==='visible'/);
 assert.match(app,/addEventListener\('online'/);
});


test('abrir el Cuaderno Digital no ejecuta escrituras ni sincronizaciones históricas',async()=>{
 const api=await read('../server/api/customers/index.js');
 const getBlock=api.slice(api.indexOf("if(req.method==='GET')"),api.indexOf(" await ensureSchema();",api.indexOf("if(req.method==='GET')"))>0?api.indexOf(" await ensureSchema();",api.indexOf("if(req.method==='GET')")):api.indexOf(" await requirePermission(me,'orders.create')"));
 assert.doesNotMatch(getBlock,/insert into customers|update service_orders/i);
 assert.match(api,/await ensureSchema\(\);\s*await requirePermission\(me,'orders.create'\)/);
 assert.match(getBlock,/orders\.view/);
});

test('el Cuaderno Digital consulta inmediatamente al abrir y cancela búsquedas anteriores',async()=>{
 const book=await read('../src/components/CustomerBook.jsx');
 assert.match(book,/const controller=new AbortController\(\)/);
 assert.match(book,/signal:controller\.signal/);
 assert.match(book,/const delay=query\.trim\(\)\?180:0/);
 assert.match(book,/controller\.abort\(\)/);
});
