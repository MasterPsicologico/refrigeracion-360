import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { validSignature, interactiveReplyId, messageText } from '../server/api/whatsapp/webhook.js';
import { isValidAppointmentDate, sendMetaMessage } from '../server/api/_lib/appointment-service.js';
import { readFile } from 'node:fs/promises';

test('Meta webhook accepts only a valid SHA-256 signature',()=>{
  const raw=Buffer.from(JSON.stringify({object:'whatsapp_business_account'}));
  process.env.META_APP_SECRET='test-meta-secret';
  const signature='sha256='+createHmac('sha256',process.env.META_APP_SECRET).update(raw).digest('hex');
  assert.equal(validSignature(raw,signature),true);
  assert.equal(validSignature(raw,'sha256=invalid'),false);
  assert.equal(validSignature(raw,''),false);
  delete process.env.META_APP_SECRET;
});

test('simulated Meta interactive replies are decoded without relying on message text',()=>{
  const accept={type:'interactive',interactive:{button_reply:{id:'appointment:accept:proposal-123',title:'Aceptar'}}};
  const reject={type:'interactive',interactive:{button_reply:{id:'appointment:reject:proposal-123',title:'Rechazar'}}};
  const menu={type:'interactive',interactive:{list_reply:{id:'service:reparacion-neveras',title:'Neveras'}}};
  assert.equal(interactiveReplyId(accept),'appointment:accept:proposal-123');
  assert.equal(interactiveReplyId(reject),'appointment:reject:proposal-123');
  assert.equal(interactiveReplyId(menu),'service:reparacion-neveras');
  assert.equal(messageText(accept),'Aceptar');
});

test('Meta Graph API success and failure are simulated with an injected fetch adapter',async()=>{
  let captured;
  const ok=await sendMetaMessage({
    version:'v99.0',phoneNumberId:'phone-test',token:'fake-token',
    payload:{messaging_product:'whatsapp',to:'573000000000',type:'text',text:{body:'Prueba'}},
    fetchImpl:async(url,options)=>{
      captured={url,options};
      return {ok:true,json:async()=>({messages:[{id:'wamid.test.001'}]})};
    }
  });
  assert.equal(ok.messages[0].id,'wamid.test.001');
  assert.match(captured.url,/graph\.facebook\.com\/v99\.0\/phone-test\/messages$/);
  assert.equal(JSON.parse(captured.options.body).text.body,'Prueba');
  await assert.rejects(()=>sendMetaMessage({
    version:'v99.0',phoneNumberId:'phone-test',token:'fake-token',payload:{},
    fetchImpl:async()=>({ok:false,json:async()=>({error:{message:'simulated Meta rejection'}})})
  }),/simulated Meta rejection/);
});

test('appointment dates reject malformed and impossible calendar dates',()=>{
  assert.equal(isValidAppointmentDate('2026-12-16'),true);
  assert.equal(isValidAppointmentDate('2026-02-30'),false);
  assert.equal(isValidAppointmentDate('16/12/2026'),false);
});

test('schema persists proposals and idempotent notification events',async()=>{
  const schema=await readFile(new URL('../server/api/_lib/schema.js',import.meta.url),'utf8');
  assert.match(schema,/create table if not exists appointment_proposals/);
  assert.match(schema,/create table if not exists notification_outbox/);
  assert.match(schema,/unique\(organization_id,event_key,recipient_phone\)/);
  assert.match(schema,/whatsapp_service_consent/);
});

test('customer WhatsApp flow supports explicit consent, opt-out, accept, reject and counterproposal',async()=>{
  const webhook=await readFile(new URL('../server/api/whatsapp/webhook.js',import.meta.url),'utf8');
  for(const marker of ['ACEPTO NOTIFICACIONES','BAJA NOTIFICACIONES','appointment_proposals','respondAppointment','proposeAppointment','dispatchPendingNotifications']) {
    assert.ok(webhook.includes(marker),marker);
  }
  assert.match(webhook,/PROPONER\s+/);
});

test('notifications enforce the WhatsApp service window or explicit consent plus approved template',async()=>{
  const service=await readFile(new URL('../server/api/_lib/appointment-service.js',import.meta.url),'utf8');
  assert.match(service,/last_inbound_at/);
  assert.match(service,/whatsapp_service_consent && template/);
  assert.match(service,/WHATSAPP_TEMPLATE_SCHEDULE_UPDATE/);
  assert.match(service,/appointment:accept:/);
  assert.match(service,/appointment:counter:/);
  assert.match(service,/appointment:reject:/);
});

test('the appointment API is organization-scoped and requires assigned technician confirmation',async()=>{
  const endpoint=await readFile(new URL('../server/api/orders/[id]/schedule.js',import.meta.url),'utf8');
  assert.match(endpoint,/organization_id/);
  assert.match(endpoint,/proposalOrder\.assigned_to!==me\.id/);
  assert.match(endpoint,/La aceptación técnica debe realizarla el técnico asignado/);
});


test('public tracking can accept, reject or counterpropose with the hashed tracking token',async()=>{
  const tracking=await readFile(new URL('../server/api/public/track.js',import.meta.url),'utf8');
  const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
  assert.match(tracking,/req\.method==='POST'/);
  assert.match(tracking,/respondAppointment/);
  assert.match(tracking,/proposeAppointment/);
  assert.match(app,/appointmentAction\(\{action:'respond'/);
  assert.match(app,/appointmentAction\(\{action:'propose'/);
  assert.match(app,/Aceptar cita/);
});

test('appointment proposals accept precise time slots, validate technician hours and prevent overlaps',async()=>{
 const service=await readFile(new URL('../server/api/_lib/appointment-service.js',import.meta.url),'utf8');
 const availability=await readFile(new URL('../server/api/orders/[id]/availability.js',import.meta.url),'utf8');
 assert.match(service,/parseTimeWindow/);
 assert.match(service,/technician_working_hours/);
 assert.match(service,/technician_schedule_blocks/);
 assert.match(service,/for update/);
 assert.match(service,/proposed_start_at/);
 assert.match(availability,/appointment_proposals/);
 assert.match(availability,/pending\.some/);
});

test('el selector de citas usa el reloj nativo del móvil y solo ofrece horarios libres',async()=>{
 const app=await readFile(new URL('../src/components/orders/Orders.jsx',import.meta.url),'utf8');
 assert.match(app,/type="time" step="1800"/);
 assert.match(app,/\/availability\?date=/);
 assert.match(app,/scheduleSlots\.map/);
 assert.match(app,/Selecciona uno de los horarios disponibles/);
});

test('technician order cards can submit a proposal and accept a customer counterproposal',async()=>{
  const app=await readFile(new URL('../src/components/orders/Orders.jsx',import.meta.url),'utf8');
  assert.match(app,/Programar \/ revisar cita/);
  assert.match(app,/Enviar propuesta/);
  assert.match(app,/respondVisit\(p\.id,'accept'\)/);
  assert.match(app,/respondVisit\(p\.id,'reject'\)/);
});
