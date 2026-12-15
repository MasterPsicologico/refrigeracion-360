import test from 'node:test';
import assert from 'node:assert/strict';
import { META_E2E_REQUIRED, missingMetaE2E, normalizeMetaRecipient, buildTemplateMessage } from '../scripts/meta-e2e-lib.mjs';

test('el preflight exige todas las credenciales y el destino QA',()=>{
 const env=Object.fromEntries(META_E2E_REQUIRED.map(key=>[key,'configured']));
 assert.deepEqual(missingMetaE2E(env),[]);
 assert.ok(missingMetaE2E({}).includes('META_APP_SECRET'));
 assert.ok(missingMetaE2E({}).includes('META_TEST_RECIPIENT'));
});
test('normaliza el teléfono QA sin alterar la identificación de la cuenta',()=>{
 assert.equal(normalizeMetaRecipient('+57 300-123-4567'),'573001234567');
});
test('construye mensajes de plantilla con componentes opcionales',()=>{
 const payload=buildTemplateMessage({recipient:'+57 300 123 4567',templateName:'r360_qa',language:'es_CO',components:[{type:'body',parameters:[{type:'text',text:'Prueba'}]}]});
 assert.equal(payload.to,'573001234567');
 assert.equal(payload.template.components.length,1);
 assert.throws(()=>buildTemplateMessage({recipient:'123',templateName:'x',language:'es'}));
});
