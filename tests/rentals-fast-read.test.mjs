import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL(path,import.meta.url),'utf8');

test('GET de alquileres es de solo lectura y no procesa recordatorios ni notificaciones',async()=>{
 const source=await read('../server/api/rentals/index.js');
 const getBlock=source.slice(source.indexOf("if(req.method==='GET'){"),source.indexOf("if(req.method==='POST'){"));
 assert.doesNotMatch(getBlock,/processRentalPickupReminder|dueReminderJobs|dispatchRentalNotificationOutbox|update rental_notification_jobs/);
});

test('las tareas programadas conservan el procesamiento de recordatorios fuera de GET',async()=>{
 const jobs=await read('../server/api/rental-notifications/jobs.js');
 assert.match(jobs,/processRentalPickupReminder/);
 assert.match(jobs,/dispatchRentalNotificationOutbox/);
});

test('la conexión realtime vuelve a intentar después de fallback o cierre y la sincronización API queda disponible',async()=>{
 const component=await read('../src/components/RentalOperations.jsx');
 assert.match(component,/const scheduleReconnect=\(\)=>/);
 assert.match(component,/scheduleReconnect\(\)/);
 assert.match(component,/readyState===EventSource\.CLOSED/);
 assert.match(component,/En línea · sincronización automática/);
});
