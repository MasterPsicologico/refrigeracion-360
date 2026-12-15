import { handler, requireUser, admin, only } from '../_lib/auth.js';
export default handler(async(req,res)=>{
 if(!only(req,res,'GET'))return;
 const me=await requireUser(req);await admin(me);
 const checks=[
  ['META_ACCESS_TOKEN','Token de acceso de Meta'],
  ['META_PHONE_NUMBER_ID','Identificador del número de WhatsApp'],
  ['META_WABA_ID','Identificador de la cuenta de WhatsApp Business'],
  ['META_VERIFY_TOKEN','Token de verificación del webhook'],
  ['META_APP_SECRET','Secreto de la aplicación para validar firma']
 ];
 const configured=checks.map(([key,label])=>({key,label,configured:Boolean(process.env[key])}));
 return res.json({ready:configured.every(x=>x.configured),configured,missing:configured.filter(x=>!x.configured).map(x=>x.key),note:'La presencia de variables no demuestra que los permisos, el número, las plantillas o el webhook estén validados. Ejecuta la prueba real de Meta con un destinatario de prueba autorizado.'});
});
