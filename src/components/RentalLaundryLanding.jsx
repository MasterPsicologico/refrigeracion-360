import React,{useState} from 'react';
import {MapPin,MessageCircle,CalendarDays,Truck,Shirt,CheckCircle2,ArrowRight,Clock} from 'lucide-react';
import './RentalLaundryLanding.css';

const WHATSAPP='573189517239';
const whatsappUrl='https://wa.me/'+WHATSAPP+'?text='+encodeURIComponent('Hola, quiero alquilar una lavadora semiautomática a domicilio en Aguachica. ¿Me pueden compartir disponibilidad y tarifas?');

export default function RentalLaundryLanding({loading,service,error,busy,form,setForm,onSubmit,sent,setSent}){
 const [duration,setDuration]=useState('4 horas');
 const [details,setDetails]=useState('');
 const submit=e=>{
  e.preventDefault();
  setForm(v=>({...v,equipment:'Lavadora semiautomática',service_type:'Alquiler',description:'Duración solicitada: '+duration+'. '+details}));
  // The request is sent on the next event loop after React applies the form update.
  requestAnimationFrame(()=>onSubmit({preventDefault(){}}));
 };
 if(loading)return <main className="rental-page"><div className="rental-loading">Cargando alquiler…</div></main>;
 if(!service)return <main className="rental-page"><div className="rental-loading"><h1>Alquiler no disponible</h1><p>{error||'Intenta nuevamente más tarde.'}</p><a href="/">Volver a Refrigeración 360</a></div></main>;
 return <main className="rental-page">
  <header className="rental-topbar"><a href="/" className="rental-brand">REFRIGERACIÓN <b>360°</b></a><a href={whatsappUrl} target="_blank" rel="noreferrer" className="rental-top-contact"><MessageCircle size={18}/> WhatsApp</a></header>
  <section className="rental-poster">
   <div className="rental-headline"><span>ALQUILER DE</span><strong>LAVADORAS</strong><b>A DOMICILIO</b></div>
   <div className="rental-machine-wrap"><img src="/lavadora-semiautomatica.webp" alt="Lavadora semiautomática blanca de dos tinas"/></div>
   <div className="rental-contact-lines"><div><MapPin/><b>AGUACHICA, CÉSAR</b></div><a href={whatsappUrl} target="_blank" rel="noreferrer"><MessageCircle/><strong>318 951 7239</strong></a></div>
   <div className="rental-steps">
    <article><span><CheckCircle2/></span><b>1. ELIGE</b><small>Tu lavadora</small></article>
    <article><span><CalendarDays/></span><b>2. RESERVA</b><small>El tiempo que necesitas</small></article>
    <article><span><Truck/></span><b>3. LLEVAMOS</b><small>A tu domicilio</small></article>
    <article><span><Shirt/></span><b>4. DISFRUTA</b><small>Nosotros la llevamos</small></article>
   </div>
   <a className="rental-main-cta" href="#rental-request"><MessageCircle/> SOLICITAR POR WHATSAPP <ArrowRight/></a>
  </section>
  <section className="rental-request" id="rental-request">
   <div><span className="rental-mini-label">RESERVA TU LAVADORA</span><h2>La llevamos hasta tu casa.</h2><p>Déjanos tus datos y coordinamos contigo la disponibilidad, el tiempo de alquiler y la entrega en Aguachica.</p><a href={whatsappUrl} target="_blank" rel="noreferrer" className="rental-inline-wa"><MessageCircle/> Escribir directamente al WhatsApp</a></div>
   <form onSubmit={submit}>
    <h3>Solicitar alquiler</h3>
    <label>Nombre completo<input required minLength="2" maxLength="120" value={form.customer_name} onChange={e=>setForm({...form,customer_name:e.target.value})} placeholder="Tu nombre"/></label>
    <label>Tu WhatsApp<input required minLength="6" maxLength="40" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} placeholder="Número de contacto"/></label>
    <label>Dirección de entrega<input required minLength="5" maxLength="300" value={form.address} onChange={e=>setForm({...form,address:e.target.value,city:'Aguachica'})} placeholder="Barrio y dirección"/></label>
    <label>¿Por cuánto tiempo la necesitas?<select value={duration} onChange={e=>setDuration(e.target.value)}><option>4 horas</option><option>8 horas</option><option>12 horas</option><option>1 día</option><option>Varios días</option></select></label>
    <label>Detalles adicionales<textarea value={details} onChange={e=>setDetails(e.target.value)} placeholder="Fecha que necesitas y cualquier indicación…"/></label>
    {error&&<p className="rental-error">{error}</p>}
    <button disabled={busy}>{busy?'Enviando…':'Enviar solicitud de alquiler'} <ArrowRight size={18}/></button>
    {sent&&<p className="rental-success">¡Solicitud recibida! Código: {sent.code}</p>}
   </form>
  </section>
  <footer className="rental-footer">ALQUILER DE LAVADORAS A DOMICILIO · AGUACHICA, CÉSAR · <a href={whatsappUrl} target="_blank" rel="noreferrer">318 951 7239</a></footer>
  <a className="rental-mobile-wa" href={whatsappUrl} target="_blank" rel="noreferrer"><MessageCircle/> SOLICITAR</a>
 </main>;
}
