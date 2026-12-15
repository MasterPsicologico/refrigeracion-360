export const META_E2E_REQUIRED = [
 'WHATSAPP_ACCESS_TOKEN','WHATSAPP_PHONE_NUMBER_ID','WHATSAPP_WABA_ID',
 'WHATSAPP_VERIFY_TOKEN','META_APP_SECRET','META_TEST_RECIPIENT',
 'META_TEST_TEMPLATE','WHATSAPP_API_VERSION'
];
export const missingMetaE2E = (env=process.env) => META_E2E_REQUIRED.filter(key=>!env[key]);
export const normalizeMetaRecipient = value => String(value||'').replace(/\D/g,'');
export function buildTemplateMessage({recipient,templateName,language,components=[]}){
 const to=normalizeMetaRecipient(recipient);
 if(to.length<10)throw new Error('Destinatario de prueba inválido.');
 if(!templateName||!language)throw new Error('Plantilla y lenguaje son obligatorios.');
 if(!Array.isArray(components))throw new Error('Los componentes de plantilla deben ser un arreglo JSON.');
 return {messaging_product:'whatsapp',to,type:'template',template:{name:templateName,language:{code:language},...(components.length?{components}:{})}};
}
