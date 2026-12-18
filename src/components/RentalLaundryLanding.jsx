import React from 'react';
import RentalRequestForm from './RentalRequestForm.jsx';
import {MapPin,CalendarDays,Truck,Shirt,CheckCircle2} from 'lucide-react';
import './RentalLaundryLanding.css';

const WHATSAPP='573189517239';
const whatsappUrl='https://wa.me/'+WHATSAPP+'?text='+encodeURIComponent('Hola, soy cliente de LavaExpress. Quiero alquilar una lavadora semiautomática a domicilio en Aguachica. ¿Me pueden compartir disponibilidad y tarifas?');

function WhatsAppMark(){
 return <svg className="rental-wa-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.52 3.48A11.86 11.86 0 0 0 12.08 0C5.52 0 .18 5.34.18 11.9c0 2.1.55 4.15 1.6 5.96L.08 24l6.3-1.65a11.9 11.9 0 0 0 5.7 1.45h.01c6.56 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.17-3.47-8.42ZM12.09 21.8h-.01a9.9 9.9 0 0 1-5.04-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.87 9.87 0 0 1-1.52-5.27c0-5.46 4.45-9.9 9.92-9.9a9.84 9.84 0 0 1 7.01 2.91 9.84 9.84 0 0 1 2.9 7.02c0 5.47-4.45 9.92-9.92 9.92Zm5.44-7.42c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.47-.89-.79-1.49-1.76-1.66-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.08-.8.37-.27.3-1.04 1.02-1.04 2.49s1.07 2.89 1.22 3.09c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.5 1.69.64.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.42.25-.7.25-1.3.17-1.42-.08-.13-.27-.2-.57-.35Z"/></svg>;
}

export default function RentalLaundryLanding({loading,service,error}){
 if(loading)return <main className="rental-page"><div className="rental-loading">Cargando alquiler…</div></main>;
 if(!service)return <main className="rental-page"><div className="rental-loading"><h1>Alquiler no disponible</h1><p>{error||'Intenta nuevamente más tarde.'}</p><a href="/">Volver a Refrigeración 360</a></div></main>;
 return <main className="rental-page">
  <header className="rental-topbar"><a href="/" className="rental-brand">LAVA<b>EXPRESS</b></a></header>
  <section className="rental-poster">
   <div className="rental-headline"><span>ALQUILER DE</span><strong>LAVADORAS</strong><b>A DOMICILIO</b></div>
   <div className="rental-machine-wrap"><img src="/lavadora-semiautomatica.webp" alt="Lavadora semiautomática blanca de dos tinas"/></div>
   <div className="rental-contact-lines"><div><MapPin/><b>AGUACHICA, CESAR</b></div><a href={whatsappUrl} target="_blank" rel="noreferrer"><WhatsAppMark/><strong>318 951 7239</strong></a></div>
   <div className="rental-steps">
    <article><span><CheckCircle2/></span><b>1. ELIGE</b><small>Tu lavadora</small></article>
    <article><span><CalendarDays/></span><b>2. RESERVA</b><small>El tiempo que necesitas</small></article>
    <article><span><Truck/></span><b>3. LLEVAMOS</b><small>A tu domicilio</small></article>
    <article><span><Shirt/></span><b>4. DISFRUTA</b><small>Y despreocúpate</small></article>
   </div>
  </section>
  <a className="rental-mobile-wa" href={whatsappUrl} target="_blank" rel="noreferrer"><WhatsAppMark/><span>SOLICITAR POR WHATSAPP</span></a>
  <RentalRequestForm/>
 <section className="landing-direct-access service-explore-access" aria-label="Explora nuestros servicios"><div className="landing-direct-heading"><span>REFRIGERACIÓN 360</span><h2>Explora nuestros servicios</h2><p>Entra directamente a la página del servicio que necesitas.</p></div><div className="landing-direct-grid"><a href="/servicios/alquiler-lavadoras"><span>01</span><b>Alquiler de lavadoras</b><i>Ver servicio ↗</i></a><a href="/servicios/reparacion-lavadoras"><span>02</span><b>Reparación de lavadoras</b><i>Ver servicio ↗</i></a><a href="/servicios/reparacion-neveras"><span>03</span><b>Reparación de neveras</b><i>Ver servicio ↗</i></a><a href="/servicios/aires-acondicionados"><span>04</span><b>Aires acondicionados</b><i>Ver servicio ↗</i></a><a href="/servicios/refrigeracion-comercial"><span>05</span><b>Refrigeración comercial</b><i>Ver servicio ↗</i></a><a href="/servicios/mantenimiento-empresarial"><span>06</span><b>Mantenimiento empresarial</b><i>Ver servicio ↗</i></a></div></section>
 </main>;
}
