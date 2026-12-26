import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  INTAKE_FIELDS, INTAKE_PROMPTS, nextIntakeField, advanceIntake,
  SCHEDULE_STATES, proposeSchedule, respondToSchedule, maySendProactiveWhatsApp
} from '../server/api/_lib/omnichannel-workflow.js';

test('la solicitud compartida exige todos los datos mínimos y avanza un campo a la vez',()=>{
  assert.equal(nextIntakeField({}), 'service_slug');
  const first=advanceIntake({},'service_slug','reparacion-neveras');
  assert.equal(first.next_field,'equipment');
  assert.equal(first.prompt,INTAKE_PROMPTS.equipment);
  let data=first.data;
  for(const field of INTAKE_FIELDS.slice(1)) data=advanceIntake(data,field,'respuesta de prueba').data;
  assert.equal(nextIntakeField(data),null);
});

test('no permite respuestas vacías ni campos desconocidos',()=>{
  assert.throws(()=>advanceIntake({},'unknown','x'));
  assert.throws(()=>advanceIntake({},'city','  '));
});

test('si el técnico propone otra fecha, el cliente debe aceptarla expresamente',()=>{
  const proposal=proposeSchedule({actor:'technician',date:'2026-12-16',time_window:'08:00-12:00',current_state:SCHEDULE_STATES.REQUESTED});
  assert.equal(proposal.state,SCHEDULE_STATES.WAITING_CUSTOMER);
  assert.throws(()=>respondToSchedule(proposal,{actor:'technician',accepted:true}));
  const accepted=respondToSchedule(proposal,{actor:'customer',accepted:true});
  assert.equal(accepted.state,SCHEDULE_STATES.CONFIRMED);
  assert.ok(accepted.confirmed_at);
});

test('un rechazo nunca confirma la cita y devuelve el caso a gestión',()=>{
  const proposal=proposeSchedule({actor:'technician',date:'2026-12-16',time_window:'08:00-12:00',current_state:SCHEDULE_STATES.REQUESTED});
  const rejected=respondToSchedule(proposal,{actor:'customer',accepted:false});
  assert.equal(rejected.state,SCHEDULE_STATES.NEEDS_ADMIN);
  assert.equal(rejected.confirmed_at,null);
});

test('los mensajes proactivos requieren consentimiento y ventana o plantilla aprobada',()=>{
  assert.equal(maySendProactiveWhatsApp({consent:false,templateApproved:true,withinServiceWindow:false}),false);
  assert.equal(maySendProactiveWhatsApp({consent:true,templateApproved:false,withinServiceWindow:false}),false);
  assert.equal(maySendProactiveWhatsApp({consent:true,templateApproved:true,withinServiceWindow:false}),true);
  assert.equal(maySendProactiveWhatsApp({consent:true,templateApproved:false,withinServiceWindow:true}),true);
  assert.equal(maySendProactiveWhatsApp({consent:false,templateApproved:false,withinServiceWindow:true}),true);
});

test('si el cliente propone una fecha, el técnico debe aceptarla antes de confirmar',()=>{
  const proposal=proposeSchedule({actor:'customer',date:'2026-12-17',time_window:'12:00-16:00',current_state:SCHEDULE_STATES.REQUESTED});
  assert.equal(proposal.state,SCHEDULE_STATES.WAITING_TECHNICIAN);
  const confirmed=respondToSchedule(proposal,{actor:'technician',accepted:true});
  assert.equal(confirmed.state,SCHEDULE_STATES.CONFIRMED);
  assert.ok(confirmed.confirmed_at);
});


test('el webhook conecta WhatsApp con la creación de órdenes y el enlace de seguimiento',async()=>{
  const webhook=await readFile(new URL('../server/api/whatsapp/webhook.js',import.meta.url),'utf8');
  for(const marker of [
    'validSignature(raw',
    'phoneId = phoneNumberId',
    'intakePrompts',
    'intakeFields',
    'randomBytes(32)',
    'tracking_token_hash',
    'order_history',
    'related_order_id',
    'handoff_required=true',
    '/?seguimiento='
  ]) assert.ok(webhook.includes(marker),marker);
});

test('la API pública conserva el seguimiento y el mismo modelo de orden',async()=>{
  const tracking=await readFile(new URL('../server/api/public/track.js',import.meta.url),'utf8');
  const request=await readFile(new URL('../server/api/public/request.js',import.meta.url),'utf8');
  assert.match(tracking,/tracking_token_hash/);
  assert.match(tracking,/order_history/);
  assert.match(request,/tracking_token_hash/);
  assert.match(request,/randomBytes\(32\)/);
});


test('la web solicita ciudad y preferencia de fecha/franja sin confirmar una cita',async()=>{
  const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
  const request=await readFile(new URL('../server/api/public/request.js',import.meta.url),'utf8');
  const tracking=await readFile(new URL('../server/api/public/track.js',import.meta.url),'utf8');
  for(const field of ['city','preferred_date','preferred_time_window']) {
    assert.ok(app.includes(field),field);
    assert.ok(request.includes(field),field);
  }
  assert.ok(app.includes('type="date"'));
  assert.ok(request.includes("confirmed:false"));
  assert.ok(tracking.includes("schedule_requested"));
});

test('la solicitud web y WhatsApp pueden quedar vinculadas al mismo cliente y orden',async()=>{
  const request=await readFile(new URL('../server/api/public/request.js',import.meta.url),'utf8');
  const webhook=await readFile(new URL('../server/api/whatsapp/webhook.js',import.meta.url),'utf8');
  assert.ok(request.includes('whatsapp_conversations'));
  assert.ok(request.includes('related_order_id'));
  assert.ok(webhook.includes('recentOrder'));
  assert.ok(webhook.includes('related_order_id'));
  assert.ok(webhook.includes('on conflict (organization_id, phone_e164)'));
});
