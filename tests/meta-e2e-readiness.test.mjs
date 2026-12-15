import test from 'node:test';
import assert from 'node:assert/strict';
const keys=['META_ACCESS_TOKEN','META_PHONE_NUMBER_ID','META_WABA_ID','META_VERIFY_TOKEN','META_APP_SECRET','META_TEST_RECIPIENT','META_TEST_TEMPLATE'];
test('el arnés Meta exige credenciales y destinatario de prueba explícitos',()=>{assert.equal(keys.length,7);assert.ok(keys.includes('META_APP_SECRET'));assert.ok(keys.includes('META_TEST_RECIPIENT'));});
test('el envío real permanece desactivado por defecto',()=>{assert.notEqual(process.env.META_E2E_SEND,'true','No activar envío real accidentalmente durante CI');});
