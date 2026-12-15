import { handler, requireUser, admin, only } from '../_lib/auth.js';
export default handler(async(req,res)=>{
 if(!only(req,res,'GET'))return;
 const me=await requireUser(req);await admin(me);
 const checks=[
  ['WHATSAPP_ACCESS_TOKEN','Token de acceso de WhatsApp Cloud API'],
  ['WHATSAPP_PHONE_NUMBER_ID','Identificador del número emisor'],
  ['WHATSAPP_VERIFY_TOKEN','Token de verificación del webhook'],
  ['META_APP_SECRET','Secreto de la aplicación para validar firma'],
  ['WHATSAPP_API_VERSION','Versión de Graph API']
 ];
 const configured=checks.map(([key,label])=>({key,label,configured:Boolean(process.env[key])}));\n const optional=[{key:'WHATSAPP_WABA_ID',label:'WABA ID para prueba Graph API'},{key:'META_TEST_RECIPIENT',label:'Destinatario QA autorizado'},{key:'META_TEST_TEMPLATE',label:'Plantilla de prueba aprobada'}].map(x=>({...x,configured:Boolean(process.env[x.key]),optional:true}));
 return res.json({ready:configured.every(x=>x.configured),configured,optional,missing:configured.filter(x=>!x.configured).map(x=>x.key),note:'La presencia de variables no demuestra que los permisos, el número, las plantillas o el webhook estén validados. Ejecuta la prueba real de Meta con un destinatario de prueba autorizado.'});
});
