import postgres from 'postgres';
import {requireUser,requirePermission} from './_lib/auth.js';
import {ensureSchema} from './_lib/schema.js';
import {ensureRentalSchema} from './_lib/rental-schema.js';

export const config={maxDuration:60};

export default async function events(req,res){
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'Método no permitido.'})}
 let listener=null,unlisten=null,heartbeat=null,limit=null,closed=false;
 const cleanup=async()=>{
  if(closed)return;closed=true;
  if(heartbeat)clearInterval(heartbeat);
  if(limit)clearTimeout(limit);
  try{if(typeof unlisten==='function')await unlisten()}catch{}
  try{if(listener)await listener.end({timeout:2})}catch{}
 };
 res.on('close',cleanup);
 try{
  await ensureSchema();await ensureRentalSchema();
  const user=await requireUser(req);await requirePermission(user,'orders.view');
  res.statusCode=200;
  res.setHeader('Content-Type','text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control','no-cache, no-transform');
  res.setHeader('Connection','keep-alive');
  res.setHeader('X-Accel-Buffering','no');
  if(typeof res.flushHeaders==='function')res.flushHeaders();
  const directUrl=process.env.DATABASE_URL;
  if(!directUrl){
   res.write('event: fallback\ndata: {"reason":"direct_database_url_missing"}\n\n');
   res.end();await cleanup();return;
  }
  listener=postgres(directUrl,{ssl:'require',max:1,idle_timeout:0,connect_timeout:8,prepare:false});
  unlisten=await listener.listen('r360_events',payload=>{
   if(closed)return;
   try{
    const event=JSON.parse(payload);
    if(String(event.organization_id)!==String(user.organization_id))return;
    res.write('event: change\ndata: {"scope":"organization"}\n\n');
   }catch{}
  });
  res.write('retry: 2500\nevent: ready\ndata: {}\n\n');
  heartbeat=setInterval(()=>{if(!closed)try{res.write(': heartbeat\\n\\n')}catch{}},15000);
  limit=setTimeout(()=>{if(!closed){try{res.write('event: reconnect\\ndata: {}\\n\\n');res.end()}catch{}cleanup()}},45000);
  await new Promise(resolve=>{if(closed)return resolve();res.once('close',resolve)});
 }catch(error){
  if(!res.headersSent){res.statusCode=200;res.setHeader('Content-Type','text/event-stream; charset=utf-8');res.setHeader('Cache-Control','no-cache');}
  try{res.write('event: fallback\ndata: {"reason":"realtime_unavailable"}\n\n');res.end()}catch{}
 }finally{await cleanup()}
}
