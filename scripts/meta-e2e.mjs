import assert from 'node:assert/strict';

const required=['WHATSAPP_ACCESS_TOKEN','WHATSAPP_PHONE_NUMBER_ID','WHATSAPP_WABA_ID','WHATSAPP_VERIFY_TOKEN','META_APP_SECRET','META_TEST_RECIPIENT','META_TEST_TEMPLATE','WHATSAPP_API_VERSION'];
const missing=required.filter(key=>!process.env[key]);
if(missing.length){console.error('META_E2E_BLOCKED: faltan variables: '+missing.join(', '));process.exit(2);}
const token=process.env.WHATSAPP_ACCESS_TOKEN,phoneId=process.env.WHATSAPP_PHONE_NUMBER_ID,wabaId=process.env.WHATSAPP_WABA_ID;
const version=(process.env.WHATSAPP_API_VERSION||'v23.0').replace(/^v/,'v');
const base='https://graph.facebook.com/'+version;
async function graph(path,options={}){const response=await fetch(base+path,{...options,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(options.headers||{})}});const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error('Graph API '+response.status+': '+JSON.stringify(body.error||body).slice(0,500));return body;}
console.log('1/4 Validando acceso y número de WhatsApp…');
const phone=await graph('/'+phoneId+'?fields=id,display_phone_number,verified_name,quality_rating,code_verification_status');
assert.equal(phone.id,phoneId,'El phone_number_id devuelto no coincide');
console.log('Número accesible:',phone.display_phone_number||phone.id,'· calidad:',phone.quality_rating||'no informada');
console.log('2/4 Validando WABA y plantillas aprobadas…');
const account=await graph('/'+wabaId+'?fields=id,name');
assert.equal(account.id,wabaId);
const templates=await graph('/'+wabaId+'/message_templates?limit=100&fields=name,status,language,category');
const template=templates.data?.find(item=>item.name===process.env.META_TEST_TEMPLATE&&item.status==='APPROVED');
assert.ok(template,'La plantilla de prueba indicada no existe o no está aprobada');
console.log('Plantilla aprobada:',template.name,template.language);
if(process.env.META_E2E_SEND!=='true'){
 console.log('3/4 Envío omitido por seguridad. Para enviar al destinatario de prueba autorizado define META_E2E_SEND=true.');
 console.log('4/4 Preflight correcto. Falta validar recepción firmada y respuesta del webhook con el teléfono de prueba.');
 process.exit(0);
}
console.log('3/4 Enviando plantilla de prueba al destinatario autorizado…');
const recipient=process.env.META_TEST_RECIPIENT.replace(/\D/g,'');
assert.ok(recipient.length>=10,'META_TEST_RECIPIENT no parece un número válido');
const send=await graph('/'+phoneId+'/messages',{method:'POST',body:JSON.stringify({messaging_product:'whatsapp',to:recipient,type:'template',template:{name:template.name,language:{code:template.language}}})});
assert.ok(send.messages?.[0]?.id,'Meta no devolvió wamid');
console.log('Mensaje aceptado por Meta:',send.messages[0].id);
console.log('4/4 Mensaje encolado. La recepción real debe comprobarse en el webhook de Preview usando el mismo wamid; este script no simula ni falsifica una entrega entrante.');
