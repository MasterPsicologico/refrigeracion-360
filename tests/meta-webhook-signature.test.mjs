import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { validSignature } from '../server/api/whatsapp/webhook.js';

test('el webhook acepta únicamente firmas HMAC SHA-256 válidas de Meta',()=>{
 const previous=process.env.META_APP_SECRET;
 process.env.META_APP_SECRET='secret-de-prueba-r360';
 const raw=Buffer.from('{"object":"whatsapp_business_account","entry":[]}');
 const signature='sha256='+createHmac('sha256',process.env.META_APP_SECRET).update(raw).digest('hex');
 assert.equal(validSignature(raw,signature),true);
 assert.equal(validSignature(raw,'sha256='+'0'.repeat(64)),false);
 assert.equal(validSignature(raw,''),false);
 if(previous===undefined)delete process.env.META_APP_SECRET;else process.env.META_APP_SECRET=previous;
});
