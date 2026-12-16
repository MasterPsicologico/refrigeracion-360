import React,{useEffect,useState} from 'react';
import {Search,Plus,RefreshCw,X,Users,CalendarClock} from 'lucide-react';
import {apiUrl} from '../lib/api-url.js';
const api=async(path,options={})=>{const r=await fetch(apiUrl('/api'+path),{credentials:'include',headers:{'Content-Type':'application/json'},...options});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'No fue posible consultar los clientes.');return d};
const money=n=>new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0}).format(Number(n)||0);
export default function RentalCustomerBook({businessId,onClose}){
 const [customers,setCustomers]=useState([]),[q,setQ]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [form,setForm]=useState({full_name:'',phone:'',address:'',city:'',frequency:'unknown',followup_at:'',notes:''});
 const refresh=async()=>{setBusy(true);setError('');try{const d=await api('/rentals/customers?business_id='+encodeURIComponent(businessId)+'&q='+encodeURIComponent(q));setCustomers(d.customers||[])}catch(e){setError(e.message)}finally{setBusy(false)}};
 useEffect(()=>{refresh()},[businessId]);
 const save=async e=>{e.preventDefault();setBusy(true);setError('');try{await api('/rentals/customers?business_id='+encodeURIComponent(businessId),{method:'POST',body:JSON.stringify({action:'upsert',business_id:businessId,...form,followup_at:form.followup_at?new Date(form.followup_at).toISOString():null})});setForm({full_name:'',phone:'',address:'',city:'',frequency:'unknown',followup_at:'',notes:''});setNotice('Cliente guardado correctamente.');await refresh()}catch(e){setError(e.message)}finally{setBusy(false)}};
 return <div className="rental-fullscreen" role="dialog" aria-modal="true"><section className="rental-customer-book">
  <header><div><span>CUADERNO DIGITAL</span><h2>Clientes de esta empresa</h2><small>Información privada del negocio, separada de las demás empresas.</small></div><button type="button" onClick={onClose}><X/></button></header>
  {error&&<p className="rental-customer-error">{error}</p>}{notice&&<p className="rental-customer-notice">{notice}</p>}
  <form className="rental-customer-form" onSubmit={save}>
   <h3><Plus size={16}/> Registrar o actualizar cliente</h3>
   <label>Nombre<input required minLength={2} value={form.full_name} onChange={e=>setForm({...form,full_name:e.target.value})}/></label>
   <label>Teléfono / WhatsApp<input required value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></label>
   <label>Dirección<input value={form.address} onChange={e=>setForm({...form,address:e.target.value})}/></label>
   <label>Ciudad<input value={form.city} onChange={e=>setForm({...form,city:e.target.value})}/></label>
   <label>Frecuencia<select value={form.frequency} onChange={e=>setForm({...form,frequency:e.target.value})}><option value="unknown">Sin clasificar</option><option value="daily">Diaria</option><option value="weekly">Semanal</option><option value="monthly">Mensual</option><option value="occasional">Ocasional</option></select></label>
   <label>Próximo seguimiento<input type="datetime-local" value={form.followup_at} onChange={e=>setForm({...form,followup_at:e.target.value})}/></label>
   <label className="wide">Observaciones<textarea value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></label>
   <button className="rental-primary" disabled={busy}>Guardar cliente</button>
  </form>
  <div className="rental-customer-list-head"><h3><Users size={17}/> Registro de clientes ({customers.length})</h3><div><div className="rental-customer-search"><Search/><input placeholder="Buscar nombre o teléfono" value={q} onChange={e=>setQ(e.target.value)} onKeyDown={e=>e.key==='Enter'&&(e.preventDefault(),refresh())}/></div><button className="rental-secondary" onClick={refresh} disabled={busy}><RefreshCw size={15}/> Buscar</button></div></div>
  <div className="rental-customer-list">{customers.length?customers.map(c=><article key={c.id}><div><b>{c.full_name}</b><small>{c.phone} · {[c.address,c.city].filter(Boolean).join(', ')||'Sin dirección registrada'}</small><small>{c.rental_count||0} alquileres registrados · Facturado: {money(c.billed_total)}</small></div><div className="rental-customer-followup">{c.followup_at?<><CalendarClock size={14}/> {new Date(c.followup_at).toLocaleString('es-CO')}</>:'Sin seguimiento programado'}</div></article>):<p className="rental-customer-empty">Todavía no hay clientes registrados en este cuaderno. Los alquileres nuevos también se incorporarán automáticamente.</p>}</div>
 </section></div>;
}
