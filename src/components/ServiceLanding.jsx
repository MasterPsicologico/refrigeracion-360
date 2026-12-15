import React from 'react';
import {MapPin,CalendarDays,Truck,CheckCircle2,WashingMachine,Refrigerator,Wind,Wrench,ShieldCheck,Building2,ClipboardCheck,Snowflake} from 'lucide-react';
import './RentalLaundryLanding.css';

const WHATSAPP='573189517239';

const SERVICES={
 'reparacion-lavadoras':{
  top:'MANTENIMIENTO Y',middle:'REPARACIÓN DE',bottom:'LAVADORAS',
  description:'Mantenimiento preventivo, diagnóstico y reparación de lavadoras de diferentes marcas. Cuéntanos qué le sucede a tu equipo y coordinamos la atención.',
  image:'https://egiteknik.com/assets/images/teknisi-asia-2.png',imagePosition:'62% center',alt:'Lavadora de carga frontal abierta mientras se realiza una reparación con herramientas',
  steps:[['Cuéntanos','Qué falla presenta'],['Indica','La marca de tu lavadora'],['Coordinamos','El diagnóstico técnico'],['Solucionamos','Mantenimiento o reparación']],
  message:'Hola, buenas. Necesito mantenimiento o reparación para mi lavadora. Quisiera contarles qué problema presenta, decirles la marca y coordinar una revisión. ¿Me pueden ayudar? Gracias.'
 },
 'reparacion-neveras':{
  top:'MANTENIMIENTO Y',middle:'REPARACIÓN DE',bottom:'NEVERAS',
  description:'Servicio técnico para neveras, nevecones y congeladores. Revisamos fallas de enfriamiento, funcionamiento y conservación para coordinar el diagnóstico.',
  image:'https://srianjaneyahomecare.in/images/fr-g1.webp',imagePosition:'34% center',alt:'Nevera con el compartimento del compresor abierto durante una reparación técnica',
  steps:[['Cuéntanos','Qué sucede con el equipo'],['Indica','Tipo y marca de nevera'],['Coordinamos','La revisión técnica'],['Recuperamos','El frío de tu equipo']],
  message:'Hola, buenas. Necesito mantenimiento o reparación para una nevera o congelador. Quisiera explicarles qué falla presenta el equipo y coordinar una revisión. ¿Me pueden ayudar? Gracias.'
 },
 'aires-acondicionados':{
  top:'SERVICIO TÉCNICO PARA',middle:'AIRES',bottom:'ACONDICIONADOS',
  description:'Instalación, limpieza, mantenimiento preventivo y reparación de aires acondicionados. Cuéntanos qué equipo tienes y qué servicio necesitas.',
  image:'https://hindservice.com/media/service_jet_wash.png',imagePosition:'66% center',alt:'Aire acondicionado tipo split abierto mientras se limpian sus serpentines',
  steps:[['Cuéntanos','Qué servicio necesitas'],['Indica','Tipo y ubicación del equipo'],['Coordinamos','La visita técnica'],['Disfruta','Un ambiente confortable']],
  message:'Hola, buenas. Necesito servicio para un aire acondicionado. Quisiera consultar por instalación, limpieza, mantenimiento o reparación y coordinar la atención. ¿Me pueden orientar? Gracias.'
 },
 'refrigeracion-comercial':{
  top:'REFRIGERACIÓN',middle:'COMERCIAL',bottom:'E INDUSTRIAL',
  description:'Atención para cuartos fríos, vitrinas, congeladores comerciales, máquinas de hielo y sistemas de refrigeración para negocios e industrias.',
  image:'https://www.rapidpromemphis.com/assets/images/memphis-walk-in-cooler-repair-rpm-technician.png',imagePosition:'70% center',alt:'Unidad evaporadora y sistema de refrigeración de un cuarto frío durante mantenimiento',
  steps:[['Identifica','El equipo que necesitas'],['Cuéntanos','La falla o necesidad'],['Evaluamos','Ubicación y alcance'],['Coordinamos','La atención especializada']],
  message:'Hola, buenas. Necesito servicio técnico para un equipo de refrigeración comercial o industrial. Quisiera contarles qué equipo tengo, qué necesita y dónde está ubicado para coordinar la atención. Gracias.'
 },
 'mantenimiento-empresarial':{
  top:'PLANES DE',middle:'MANTENIMIENTO',bottom:'EMPRESARIAL',
  description:'Mantenimiento preventivo y atención programada para los equipos de refrigeración y climatización de empresas, comercios e instituciones.',
  image:'https://images.squarespace-cdn.com/content/v1/666c66ae610e1120fbbe32ee/aad8d825-450d-4d18-8ae0-7f1c48c3c947/Gemini_Generated_Image_2y0rqf2y0rqf2y0r.png',imagePosition:'65% center',alt:'Vitrina refrigerada comercial con sus componentes de enfriamiento en revisión técnica',
  steps:[['Cuéntanos','Sobre tu empresa'],['Identificamos','Tus equipos'],['Organizamos','Un plan preventivo'],['Programamos','Las visitas técnicas']],
  message:'Hola, buenas. Estoy interesado en organizar el mantenimiento preventivo de los equipos de mi empresa. Quisiera contarles qué equipos tenemos y conversar sobre un plan de atención. ¿Me pueden orientar? Gracias.'
 }
};

function WhatsAppMark(){
 return <svg className="rental-wa-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.52 3.48A11.86 11.86 0 0 0 12.08 0C5.52 0 .18 5.34.18 11.9c0 2.1.55 4.15 1.6 5.96L.08 24l6.3-1.65a11.9 11.9 0 0 0 5.7 1.45h.01c6.56 0 11.9-5.34 11.9-11.9c0-3.18-1.24-6.17-3.47-8.42ZM12.09 21.8h-.01a9.9 9.9 0 0 1-5.04-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.87 9.87 0 0 1-1.52-5.27c0-5.46 4.45-9.9 9.92-9.9a9.84 9.84 0 0 1 7.01 2.91a9.84 9.84 0 0 1 2.9 7.02c0 5.47-4.45 9.92-9.92 9.92Zm5.44-7.42c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.47-.89-.79-1.49-1.76-1.66-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.08-.8.37-.27.3-1.04 1.02-1.04 2.49s1.07 2.89 1.22 3.09c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.5 1.69.64.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.42.25-.7.25-1.3.17-1.42-.08-.13-.27-.2-.57-.35Z"/></svg>;
}

export default function ServiceLanding({slug}){
 const service=SERVICES[slug] ? {...SERVICES[slug],slug} : null;
 if(!service)return <main className="rental-page"><div className="rental-loading"><h1>Servicio no disponible</h1><p>Este servicio no está disponible actualmente.</p><a href="/">Volver a Refrigeración 360</a></div></main>;
 const requestContext = typeof window !== 'undefined' ? {
  service_slug:service.slug,
  source_page:window.location.pathname,
  city:'Aguachica'
 } : {service_slug:service.slug,source_page:'',city:'Aguachica'};
 const whatsappUrl='https://wa.me/'+WHATSAPP+'?text='+encodeURIComponent(service.message);
 return <main className="rental-page">
  <header className="rental-topbar"><a href="/" className="rental-brand">REFRIGERACIÓN <b>360°</b></a></header>
  <section className="rental-poster rental-service-poster">
   <div className="rental-headline"><span>{service.top}</span><strong>{service.middle}</strong><b>{service.bottom}</b></div>
   <div className="rental-machine-wrap"><img src={service.image} alt={service.alt} style={{objectPosition:service.imagePosition||"center"}} loading="eager" decoding="async"/></div>
   <p className="rental-service-description">{service.description}</p>
   <div className="rental-contact-lines"><div><MapPin/><b>AGUACHICA, CESAR</b></div><a href={whatsappUrl} target="_blank" rel="noreferrer"><WhatsAppMark/><strong>318 951 7239</strong></a></div>
   <div className="rental-steps">
    {service.steps.map(([title,detail],i)=><article key={title}><span>{i===0?<CheckCircle2/>:i===1?<ClipboardCheck/>:i===2?<CalendarDays/>:<ShieldCheck/>}</span><b>{i+1}. {title.toUpperCase()}</b><small>{detail}</small></article>)}
   </div>
  </section>
  <a className="rental-mobile-wa" href={whatsappUrl} target="_blank" rel="noreferrer"><WhatsAppMark/><span>SOLICITAR POR WHATSAPP</span></a>
  <section className="landing-direct-access service-explore-access" aria-label="Explora nuestros servicios"><div className="landing-direct-heading"><span>REFRIGERACIÓN 360</span><h2>Explora nuestros servicios</h2><p>Entra directamente a la página del servicio que necesitas.</p></div><div className="landing-direct-grid"><a href="/servicios/alquiler-lavadoras"><span>01</span><b>Alquiler de lavadoras</b><i>Ver servicio ↗</i></a><a href="/servicios/reparacion-lavadoras"><span>02</span><b>Reparación de lavadoras</b><i>Ver servicio ↗</i></a><a href="/servicios/reparacion-neveras"><span>03</span><b>Reparación de neveras</b><i>Ver servicio ↗</i></a><a href="/servicios/aires-acondicionados"><span>04</span><b>Aires acondicionados</b><i>Ver servicio ↗</i></a><a href="/servicios/refrigeracion-comercial"><span>05</span><b>Refrigeración comercial</b><i>Ver servicio ↗</i></a><a href="/servicios/mantenimiento-empresarial"><span>06</span><b>Mantenimiento empresarial</b><i>Ver servicio ↗</i></a></div></section>
 </main>;
}
