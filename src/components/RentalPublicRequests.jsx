import React,{useState} from 'react';
import {MessageCircle,MapPin,CheckCircle2,Clock3,ExternalLink,UserCheck,PackageCheck,Hourglass} from 'lucide-react';
import {apiUrl} from '../lib/api-url.js';
import {money} from '../lib/rental-domain.js';
export default function RentalPublicRequests({requests=[],businessId,onRefresh,availability=null}){
 const [busy,setBusy]=useState('');
 const activeRequests=requests.filter(x=>['pending','contacted'].includes(x.status));
 const pending=activeRequests.length;
 async function setStatus(id,status){
  if(busy)return;
  setBusy(id);
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{
   const response=await fetch(apiUrl('/api/rentals?business_id='+encodeURIComponent(businessId)),{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'public_request_status',request_id:id,status}),signal:controller.signal});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(data.error||'No fue posible actualizar la solicitud.');
   await onRefresh?.();
  }catch(error){
   const message=error.name==='AbortError'?'El servidor está tardando demasiado. La solicitud sigue pendiente; vuelve a intentarlo en unos segundos.':error.message||'No fue posible actualizar la solicitud.';
   window.alert(message);
  }finally{clearTimeout(timeout);setBusy('')}
 }
 return <section className="rental-public-requests"><header><div className="rental-public-heading"><span>SOLICITUDES WEB</span><h3>Solicitudes de lavadora</h3><b className="rental-public-pending">{pending} pendientes</b></div>{availability&&<div className="rental-public-availability"><button type="button" role="switch" aria-checked={availability.enabled} aria-label={availability.enabled?'Disponibilidad encendida. Desactivar':'Disponibilidad apagada. Activar'} title={availability.enabled?'Encendido':'Apagado'} className={availability.enabled?'is-on':''} disabled={availability.disabled} onClick={availability.onToggle}><span className="rental-availability-track" aria-hidden="true"><i/></span></button></div>}</header><div className="rental-public-request-list">{activeRequests.length?activeRequests.map(r=><article key={r.id}><div className="rental-public-request-main"><strong>{r.customer_name}</strong><span>{r.city}, {r.department}</span><small><MapPin size={13}/>{r.address}</small><small><Clock3 size={13}/>Entrega solicitada: {r.scheduled_delivery_at?new Date(r.scheduled_delivery_at).toLocaleString('es-CO',{dateStyle:'medium',timeStyle:'short'}):'Por coordinar'}</small><small>Modalidad: {r.pricing_mode==='open_ended'?'Tiempo libre':r.pricing_mode==='half_day'?'Medio tiempo':r.pricing_mode==='full_day'?'Día completo':'Por horas · '+(r.requested_hours||4)+' h'}</small><small>Valor de referencia: {money(r.quoted_amount)}</small><small>Solicitud recibida: {new Date(r.created_at).toLocaleString('es-CO',{dateStyle:'medium',timeStyle:'short'})}</small></div><div className="rental-public-request-actions"><a href={'https://wa.me/'+String(r.phone).replace(/\D/g,'')} target="_blank" rel="noreferrer"><MessageCircle size={15}/> WhatsApp</a>{r.latitude!=null&&r.longitude!=null&&<a href={'https://www.google.com/maps?q='+r.latitude+','+r.longitude} target="_blank" rel="noreferrer"><ExternalLink size={14}/> Mapa</a>}{['pending','contacted'].includes(r.status)?<><button disabled={busy===r.id} onClick={()=>setStatus(r.id,'contacted')}><CheckCircle2 size={15}/>{r.status==='contacted'?'Contactada ✓':'Marcar contactada'}</button><button disabled={busy===r.id} onClick={()=>setStatus(r.id,'accepted')}>{busy===r.id?'Procesando…':'Aceptar y asignar'}</button><button className="subtle" disabled={busy===r.id} onClick={()=>setStatus(r.id,'declined')}>Descartar</button></>:<span className={'rental-public-status '+r.status}>{r.status==='accepted'?'Aceptada · alquiler creado':r.status==='declined'?'Descartada':'Solicitud recibida'}</span>}{r.status==='accepted'&&<div className="rental-public-assignment"><span><UserCheck size={15}/>{r.delivery_worker_name?'Trabajador: '+r.delivery_worker_name:r.worker_assignment_status==='pending'?'Trabajador pendiente de asignación':'Trabajador por confirmar'}</span><span><PackageCheck size={15}/>{r.machine_code?'Lavadora: '+r.machine_code:r.machine_id?'Lavadora asignada':'Lavadora pendiente'}</span><span><Hourglass size={15}/>{r.estimated_delivery_at?'Estimación orientativa: '+new Date(r.estimated_delivery_at).toLocaleTimeString('es-CO',{hour:'2-digit',minute:'2-digit'}):'Hora de entrega: se confirmará con el equipo'}</span></div>}</div></article>):<p className="rental-public-empty">No hay solicitudes pendientes. Las solicitudes aceptadas ya se encuentran en Órdenes de alquiler.</p>}</div></section>;
}
