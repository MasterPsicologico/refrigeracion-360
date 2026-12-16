import React,{useEffect,useState} from 'react';
import { apiUrl } from '../lib/api-url.js';
import {Activity,RefreshCw,AlertTriangle,CheckCircle2,Clock3,Send,RotateCcw,ShieldAlert} from 'lucide-react';
import './NotificationHealth.css';
const api=async(path,options={})=>{const r=await fetch(apiUrl('/api'+path),{credentials:'include',headers:{'Content-Type':'application/json',...(options.headers||{})},...options});const d=await r.json();if(!r.ok)throw new Error(d.error||'No fue posible consultar las notificaciones.');return d};
export default function NotificationHealth(){
 const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[retrying,setRetrying]=useState('');
 async function refresh(){setBusy(true);setError('');try{setData(await api('/notifications/health'))}catch(e){setError(e.message)}finally{setBusy(false)}}
 useEffect(()=>{refresh();const timer=setInterval(refresh,20000);return()=>clearInterval(timer)},[]);
 async function retry(id){setRetrying(id);try{await api('/notifications/health',{method:'POST',body:JSON.stringify({action:'retry',id})});await refresh()}catch(e){setError(e.message)}finally{setRetrying('')}}
 const c=data?.counts||{};
 return <section className="notification-health">
  <header><div className="nh-icon"><Activity size={21}/></div><div className="nh-heading"><span>OBSERVABILIDAD</span><h2>Centro de notificaciones</h2><p>Cola de entrega, fallos y recuperación automática</p></div><button onClick={refresh} disabled={busy} aria-label="Actualizar"><RefreshCw size={17} className={busy?'nh-spin':''}/></button></header>
  {error&&<div className="nh-error"><AlertTriangle size={16}/>{error}</div>}
  {!data&&!error?<div className="nh-loading">Conectando con el centro de operaciones…</div>:<>
   <div className="nh-config"><span className={data?.whatsappConfigured?'nh-dot on':'nh-dot'}></span>{data?.whatsappConfigured?'Credenciales de WhatsApp detectadas':'Faltan credenciales de WhatsApp en el servidor'}</div>
   <div className="nh-metrics">
    {[['Pendientes',c.pending,'clock'],['En proceso',c.sending,'activity'],['Enviadas',c.sent,'send'],['Reintentos',c.retrying,'retry'],['Agotadas',c.exhausted,'alert'],['Omitidas',c.skipped,'shield']].map(([label,value,icon])=><article key={label} className={'nh-metric '+(label==='Agotadas'&&value?'danger':'')}><small>{label}</small><strong>{value??'—'}</strong></article>)}
   </div>
   <div className="nh-columns"><section><h3><ShieldAlert size={16}/> Incidentes abiertos</h3>{data?.incidents?.length?data.incidents.map(x=><article className="nh-incident" key={x.id}><span className={'nh-severity '+x.severity}>{x.severity}</span><b>{x.message}</b><small>{x.event_key} · {new Date(x.created_at).toLocaleString('es-CO')}</small></article>):<div className="nh-empty"><CheckCircle2/>Sin incidentes abiertos</div>}</section>
   <section><h3><Clock3 size={16}/> Actividad reciente</h3>{data?.recent?.length?data.recent.slice(0,8).map(x=><article className="nh-event" key={x.id}><div><b>{x.event_key}</b><small>{x.status} · {x.attempts} intento(s){x.last_error?' · '+x.last_error:''}</small></div>{['failed','skipped'].includes(x.status)&&<button disabled={retrying===x.id} onClick={()=>retry(x.id)}>{retrying===x.id?'…':<><RotateCcw size={14}/> Reintentar</>}</button>}</article>):<div className="nh-empty">Todavía no hay notificaciones registradas.</div>}</section></div>
  </>}
 </section>
}
