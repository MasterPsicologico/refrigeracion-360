import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAssistantJson, normalizeAssistantTurn, redactForModel, redactContactDetails } from '../server/api/_lib/ai-assistant.js';

const services = [
  { slug:'reparacion-lavadoras', name:'Reparación de lavadoras' },
  { slug:'reparacion-neveras', name:'Reparación de neveras' }
];

test('el asistente acepta JSON normal y JSON envuelto en bloque de código', () => {
  assert.deepEqual(parseAssistantJson('{"reply":"Hola","handoff":false}'), { reply:'Hola', handoff:false });
  assert.deepEqual(parseAssistantJson('```json\n{"reply":"Hola"}\n```'), { reply:'Hola' });
});

test('el asistente solo acepta categorías presentes en el catálogo autorizado', () => {
  const result = normalizeAssistantTurn({
    reply:'Te ayudo con tu lavadora.',
    service_slug:'servicio-inventado',
    extracted:{ equipment:'Lavadora' }
  }, services, {});
  assert.equal(result.service_slug, '');
  assert.equal(result.data.service_slug, undefined);
  assert.equal(result.data.equipment, 'Lavadora');
});

test('el asistente limita los campos extraídos y no permite campos arbitrarios', () => {
  const result = normalizeAssistantTurn({
    reply:'Perfecto.',
    service_slug:'reparacion-lavadoras',
    extracted:{
      equipment:'X'.repeat(300),
      address:'Calle 1',
      sql:'DROP TABLE customers'
    },
    handoff:true
  }, services, { city:'Aguachica' });
  assert.equal(result.service_slug, 'reparacion-lavadoras');
  assert.equal(result.data.equipment.length, 120);
  assert.equal(result.data.address, 'Calle 1');
  assert.equal(result.data.city, 'Aguachica');
  assert.equal(result.data.sql, undefined);
  assert.equal(result.handoff, true);
});

test('el siguiente campo se calcula desde los datos faltantes sin inventarlos', () => {
  const result = normalizeAssistantTurn({ reply:'¿Cuál es la dirección?' }, services, {
    service_slug:'reparacion-lavadoras',
    equipment:'Lavadora',
    description:'No centrifuga'
  });
  assert.equal(result.next_field, 'city');
  assert.equal(result.data.city, undefined);
});

test('el backend puede conservar nombre y dirección mientras la modalidad por defecto los oculta al modelo',()=>{
 const safe=redactForModel('Me llamo Ana Pérez, vivo en la Calle 12 # 8-20, y mi teléfono es 3001234567.');
 assert.match(safe,/nombre omitido/);
 assert.match(safe,/dirección omitida/);
 assert.match(safe,/teléfono omitido/);
 const result=normalizeAssistantTurn({reply:'Gracias',extracted:{customer_name:'Ana Pérez',address:'Calle 12 # 8-20'}},services,{});
 assert.equal(result.data.customer_name,'Ana Pérez');
 assert.equal(result.data.address,'Calle 12 # 8-20');
});

test('la modalidad autorizada puede compartir nombre y dirección pero nunca teléfono ni correo',()=>{
 const safe=redactContactDetails('Ana Pérez, Calle 12 # 8-20, teléfono 3001234567, correo ana@example.com');
 assert.match(safe,/Ana Pérez/);
 assert.match(safe,/Calle 12 # 8-20/);
 assert.match(safe,/teléfono omitido/);
 assert.match(safe,/correo omitido/);
});
