import { db } from '../_lib/db.js';
import { ensureSchema } from '../_lib/schema.js';
import { handler, requireUser, admin, only } from '../_lib/auth.js';
import {requirePlatformSuperAdmin} from '../_lib/platform-access.js';

const URL='https://integrate.api.nvidia.com/v1/chat/completions';
const DEFAULTS=['z-ai/glm-5.3-flash','minimaxai/minimax-m3.1-flash','nvidia/nemotron-3.5-lightning-30b-a3b'];
const clean=(v,n=1000)=>typeof v==='string'?v.trim().slice(0,n):'';
export default handler(async(req,res)=>{
 if(!only(req,res,'POST'))return;
 await ensureSchema();const me=await requireUser(req);await requirePlatformSuperAdmin(me);
 const apiKey=process.env.NVIDIA_API_KEY;if(!apiKey)return res.status(503).json({ok:false,code:'NVIDIA_API_KEY_MISSING',error:'NVIDIA_API_KEY no está configurada en este entorno.'});
 if(process.env.VERCEL_ENV==='production'&&process.env.NVIDIA_AI_LIVE_ENABLED!=='true')return res.status(409).json({ok:false,code:'NVIDIA_PRODUCTION_GATED',error:'La prueba NVIDIA está habilitada en Preview/Development. Producción permanece protegida hasta autorizar el proveedor para datos operativos.'});
 const sql=db();
 const prompt=clean(req.body?.message,1200);
 const history=Array.isArray(req.body?.history)?req.body.history.slice(-8).map(item=>({role:item?.role==='assistant'?'assistant':'user',content:clean(item?.content,1000)})).filter(item=>item.content):[];
 if(!prompt)return res.status(400).json({ok:false,error:'Escribe un mensaje de prueba.'});
 const modelList=[process.env.NVIDIA_MODEL,...(process.env.NVIDIA_FALLBACK_MODELS||'').split(','),...DEFAULTS].map(x=>clean(x,160)).filter(Boolean);
 const models=[...new Set(modelList)].slice(0,3),started=Date.now(),attempts=[];
 let last;
 for(const model of models){
  const t=Date.now();
  try{
   const response=await fetch(URL,{method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({
    model,messages:[
     {role:'system',content:'Eres el asistente conversacional de Refrigeración 360 en Colombia. Responde en español natural, breve y útil. Esta es una simulación con datos ficticios: nunca confirmes citas, pagos, asignaciones ni órdenes. No solicites ni incluyas datos personales reales. Responde como conversación natural y termina con una pregunta útil si faltan datos.'},
     ...history,{role:'user',content:prompt}
    ],temperature:.3,max_tokens:700,stream:false,chat_template_kwargs:{enable_thinking:false}
   }),signal:AbortSignal.timeout(25000)});
   const body=await response.json().catch(()=>({}));
   if(!response.ok){const e=new Error('NVIDIA HTTP '+response.status);e.status=response.status;throw e;}
   const msg=body?.choices?.[0]?.message;
   const answer=typeof msg?.content==='string'?msg.content.trim():Array.isArray(msg?.content)?msg.content.map(x=>x?.text||'').join('\n').trim():'';
   if(!answer)throw new Error('NVIDIA_EMPTY_RESPONSE');
   const latency=Date.now()-t;
   await sql`insert into ai_assistant_events(organization_id,provider,model,event_type,latency_ms,success,metadata)
    values(${me.organization_id},'nvidia',${body.model||model},'playground',${latency},true,${sql.json({synthetic:true})})`;
   return res.json({ok:true,provider:'NVIDIA NIM',model:body.model||model,reply:answer,latency_ms:latency,attempts:[...attempts,{model,ok:true,latency_ms:latency}]});
  }catch(error){last=error;attempts.push({model,ok:false,error:String(error.status||error.message||'MODEL_ERROR').slice(0,80)});if([401,403].includes(error.status))break;}
 }
 await sql`insert into ai_assistant_events(organization_id,provider,model,event_type,success,error_code,metadata)
  values(${me.organization_id},'nvidia',${models[0]||'unknown'},'playground',false,${String(last?.status||last?.message||'MODEL_ERROR').slice(0,80)},${sql.json({synthetic:true,attempts:attempts.length})})`;
 return res.status(502).json({ok:false,error:'No se obtuvo una respuesta válida de los modelos probados.',attempts});
});
