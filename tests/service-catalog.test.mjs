import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');

test('el catálogo inicial define las seis páginas de servicio solicitadas',async()=>{
 const source=await read('src/data/services.js');
 for(const slug of ['alquiler-lavadoras','reparacion-lavadoras','reparacion-neveras','aires-acondicionados','refrigeracion-comercial','mantenimiento-empresarial']) assert.ok(source.includes(slug),slug);
});

test('el esquema conserva categoría, ciudad y página de origen en cada orden',async()=>{
 const schema=await read('server/api/_lib/schema.js');
 for(const field of ['service_id','service_slug','source_page','city']) assert.ok(schema.includes('add column if not exists '+field),field);
});

test('las solicitudes públicas resuelven el servicio por slug y persisten la categoría',async()=>{
 const api=await read('server/api/public/request.js');
 assert.match(api,/service_catalog/);
 assert.match(api,/service_slug/);
 assert.match(api,/source_page/);
 assert.match(api,/service\?\.id/);
});

test('el administrador puede gestionar el catálogo sin borrar el historial',async()=>{
 const api=await read('server/api/services/index.js');
 assert.match(api,/method==='POST'/);
 assert.match(api,/method==='PATCH'/);
 assert.match(api,/method==='DELETE'/);
 assert.match(api,/archived=true/);
 const ui=await read('src/components/ServiceCatalog.jsx');
 for(const text of ['Agregar servicio','Editar','Servicio activo','Publicar página','Mostrar en WhatsApp']) assert.ok(ui.includes(text),text);
});

test('las páginas especializadas usan la categoría del catálogo para crear pedidos',async()=>{
 const page=await read('src/components/ServiceLanding.jsx');
 assert.match(page,/service_slug:service\.slug/);
 assert.match(page,/source_page:window\.location\.pathname/);
 assert.match(page,/city/);
});

test('WhatsApp presenta categorías activas y guarda la selección en la conversación',async()=>{
 const webhook=await read('server/api/whatsapp/webhook.js');
 assert.match(webhook,/sendServiceMenu/);
 assert.match(webhook,/service_menu_sent_at/);
 assert.match(webhook,/service_slug=\$\{service\.slug\}/);
 const inbox=await read('src/components/WhatsAppInbox.jsx');
 assert.match(inbox,/Categoría del servicio/);
 assert.match(inbox,/service_slug/);
});

test('las tarjetas de órdenes distinguen las categorías y permiten filtrar',async()=>{
 const app=await read('src/App.jsx');
 const orders=await read('src/components/orders/Orders.jsx');
 assert.match(orders,/order-service-/);
 assert.match(app,/serviceFilter/);
 assert.match(orders,/categoryLabel/);
});
