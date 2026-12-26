import React,{useEffect,useMemo,useState} from 'react';
import {X,Search,UserRound,MapPin,Phone,CheckCircle2,Clock,ChevronRight,Repeat2,LoaderCircle} from 'lucide-react';
import {apiUrl} from '../lib/api-url.js';

const request=async(path,signal)=>{const r=await fetch(apiUrl('/api'+path),{credentials:'include',signal,headers:{'Content-Type':'application/json'}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'No fue posible buscar el cliente.');return d};
const empty={customer_name:'',phone:'',city:'',address:'',equipment:'Nevera',service_type:'Reparación',service_slug:'',description:'',scheduled_at:'',quoted_amount:''};
export default function QuickOrderModal({catalogServices=[],initialServiceSlug='',busy=false,onClose,onSubmit}){
 const [query,setQuery]=useState(''),[results,setResults]=useState([]),[selected,setSelected]=useState(null),[form,setForm]=useState(()=>({...empty,service_slug:initialServiceSlug})),[searching,setSearching]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  const q=query.trim();
  if(q.length<2){setResults([]);setSearching(false);return}
  let active=true;const controller=new AbortController();
  const timer=setTimeout(async()=>{setSearching(true);try{const d=await request('/customers?q='+encodeURIComponent(q),controller.signal);if(active)setResults(d.customers||[])}catch(e){if(active&&!controller.signal.aborted)setError(e.message)}finally{if(active)setSearching(false)}},280);
  return()=>{active=false;clearTimeout(timer);controller.abort()};
 },[query]);
 const choose=customer=>{
  setSelected(customer);setError('');
  setForm(current=>({...current,customer_name:customer.full_name,phone:customer.phone_e164,address:customer.address||'',city:customer.city||'',equipment:customer.last_service?.equipment||'Nevera',service_type:customer.last_service?.service_type||'Reparación',description:customer.last_service?.description||''}));
  setQuery(customer.full_name);
 };
 const change=(key,value)=>setForm(current=>({...current,[key]:value}));
 const repeat=()=>{if(!selected?.last_service)return;setForm(current=>({...current,equipment:selected.last_service.equipment||current.equipment,service_type:selected.last_service.service_type||current.service_type,service_slug:selected.last_service.service_slug||'',description:selected.last_service.description||''}))};
 const submit=e=>{e.preventDefault();setError('');if(!form.customer_name.trim()||!form.phone.trim()||!form.address.trim()){setError('Confirma el nombre, teléfono y dirección del cliente.');return}onSubmit({...form,customer_name:form.customer_name.trim(),phone:form.phone.trim(),address:form.address.trim(),description:form.description.trim()||'Solicitud registrada desde el panel.'})};
 const matches=useMemo(()=>results.slice(0,8),[results]);
 return <div className="overlay quick-order-overlay" onClick={onClose}><section className="modal quick-order-modal" role="dialog" aria-modal="true" aria-labelledby="quick-order-title" onClick={e=>e.stopPropagation()}>
  <div className="quick-order-shell">
   <header className="quick-order-hero"><div><span style={{fontSize:10,letterSpacing:'.16em',fontWeight:800}}>REFRIGERACIÓN 360 · ACCESO RÁPIDO</span><h2 id="quick-order-title">{catalogServices.find(s=>s.slug===initialServiceSlug)?.name||'Crear nuevo servicio'}</h2><p>Primero encuentra al cliente. Sus datos se recuperan automáticamente.</p></div><button type="button" className="quick-order-close" aria-label="Cerrar" onClick={onClose}><X/></button></header>
   <div className="quick-order-search"><strong>Buscar cliente</strong><div className="quick-order-searchbox"><Search size={19}/><input autoFocus value={query} onChange={e=>{setQuery(e.target.value);setSelected(null);setError('')}} placeholder="Nombre, WhatsApp, dirección..."/>{searching&&<LoaderCircle size={17} className="spin"/>}{query&&<button type="button" className="iconbtn" onClick={()=>{setQuery('');setSelected(null);setResults([]);setForm({...empty,service_slug:initialServiceSlug})}}><X size={16}/></button>}</div>
    {!selected&&matches.length>0&&<div className="quick-order-results">{matches.map(c=><button type="button" className="quick-order-result" key={c.id} onClick={()=>choose(c)}><span className="quick-order-avatar">{(c.full_name||'?').trim().slice(0,1).toUpperCase()}</span><span style={{flex:1,minWidth:0}}><b>{c.full_name}</b><small>{c.phone_e164} · {[c.address,c.city].filter(Boolean).join(' · ')}</small></span><ChevronRight size={18}/></button>)}</div>}
    {!selected&&query.trim().length>=2&&!searching&&!matches.length&&<div className="quick-order-muted">No hay coincidencias. Puedes completar los datos para registrar un cliente nuevo con esta solicitud.</div>}
   </div>
   {selected&&<div className="quick-order-selected"><div className="quick-order-selected-head"><div><span className="quick-order-muted">CLIENTE IDENTIFICADO</span><br/><strong>{selected.full_name}</strong></div><button type="button" className="secondary" onClick={()=>{setSelected(null);setQuery('')}}>Cambiar</button></div><div className="quick-order-muted"><Phone size={13} style={{verticalAlign:'middle'}}/> {selected.phone_e164}　<MapPin size={13} style={{verticalAlign:'middle'}}/> {[selected.address,selected.city].filter(Boolean).join(', ')}</div>{selected.last_service&&<div className="quick-order-muted">Último servicio: {selected.last_service.service_type||'Servicio'} · {selected.last_service.equipment||'Equipo'}</div>}{selected.last_service&&<button type="button" className="secondary" onClick={repeat}><Repeat2 size={15}/> Repetir datos del último servicio</button>}</div>}
   <form onSubmit={submit} className="quick-order-wide">
    <div className="quick-order-grid">
     <label>Nombre del cliente<input required value={form.customer_name} onChange={e=>change('customer_name',e.target.value)}/></label>
     <label>WhatsApp / teléfono<input required value={form.phone} onChange={e=>change('phone',e.target.value)}/></label>
     <label>Dirección<input required value={form.address} onChange={e=>change('address',e.target.value)}/></label>
     <label>Ciudad<input value={form.city} onChange={e=>change('city',e.target.value)}/></label>
     <label>Categoría del servicio<select value={form.service_slug} onChange={e=>{const s=catalogServices.find(x=>x.slug===e.target.value);setForm(current=>({...current,service_slug:e.target.value,equipment:s?.equipment||current.equipment,service_type:s?.service_type||current.service_type}))}}><option value="">Servicio general</option>{catalogServices.filter(s=>s.active&&!s.archived).map(s=><option key={s.id} value={s.slug}>{s.name}</option>)}</select></label>
     <label>Equipo<input value={form.equipment} onChange={e=>change('equipment',e.target.value)}/></label>
     <label>Tipo de servicio<select value={form.service_type} onChange={e=>change('service_type',e.target.value)}><option>Reparación</option><option>Mantenimiento</option><option>Instalación</option><option>Servicio electrónico</option><option>Diagnóstico</option></select></label>
     <label>Valor estimado<input type="number" min="0" value={form.quoted_amount} onChange={e=>change('quoted_amount',e.target.value)}/></label>
    </div>
    <label>Detalle de la solicitud<textarea value={form.description} onChange={e=>change('description',e.target.value)} placeholder="Describe brevemente lo que necesita (opcional si ya existe historial)"/></label>
    {error&&<p className="error">{error}</p>}
    <div className="quick-order-actions"><span className="quick-order-muted">Los datos del cliente se guardan y reutilizan en futuras solicitudes.</span><button className="quick-order-primary" disabled={busy}>{busy?'Guardando solicitud…':<><CheckCircle2 size={17}/> Confirmar y crear servicio</>}</button></div>
   </form>
  </div>
 </section></div>
}
