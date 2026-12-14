import { apiUrl } from '../lib/api-url.js';
import React,{useEffect,useMemo,useState} from 'react';
import {Snowflake,WashingMachine,Refrigerator,Wind,Factory,ClipboardCheck,Wrench,MapPin,Phone,ArrowRight,ShieldCheck,Clock,CheckCircle2,ChevronLeft,CalendarDays,Building2,Camera,MessageCircle} from 'lucide-react';
import './ServiceLanding.css';
import RentalLaundryLanding from './RentalLaundryLanding.jsx';

const icons={'washing-machine':WashingMachine,refrigerator:Refrigerator,wind:Wind,factory:Factory,'clipboard-check':ClipboardCheck,wrench:Wrench};
const content={
 'alquiler-lavadoras':{eyebrow:'ALQUILER FLEXIBLE',headline:'Una lavadora lista para tu hogar, sin comprarla.',sub:'Consulta disponibilidad, duración y entrega. Cuéntanos dónde la necesitas y te contactaremos.',benefits:['Opciones de alquiler por tiempo','Entrega y recogida coordinadas','Atención según disponibilidad'],steps:['Cuéntanos dónde la necesitas','Confirmamos disponibilidad y tarifa','Coordinamos entrega y devolución']},
 'reparacion-lavadoras':{eyebrow:'SERVICIO TÉCNICO',headline:'Mantenimiento y reparación de lavadoras.',sub:'Describe la falla, dinos la marca y la ubicación. Recibimos tu solicitud para coordinar el diagnóstico.',benefits:['Diagnóstico según el tipo de falla','Atención para distintas marcas','Seguimiento de tu solicitud'],steps:['Describe el daño','Revisamos cobertura y disponibilidad','Coordinamos la visita técnica']},
 'reparacion-neveras':{eyebrow:'NEVERAS Y CONGELADORES',headline:'Recupera el frío y protege tus alimentos.',sub:'Atendemos solicitudes para neveras, nevecones y congeladores domésticos o comerciales.',benefits:['Neveras y congeladores','Diagnóstico técnico','Seguimiento del servicio'],steps:['Indica el equipo y la falla','Confirmamos cobertura','Coordinamos diagnóstico y atención']},
 'aires-acondicionados':{eyebrow:'CLIMATIZACIÓN',headline:'Disfruta un ambiente fresco y confortable.',sub:'Solicita instalación, reparación, limpieza o mantenimiento de tu aire acondicionado.',benefits:['Instalación y puesta en marcha','Mantenimiento y limpieza','Diagnóstico y reparación'],steps:['Selecciona el tipo de atención','Indica ubicación y equipo','Coordinamos la visita']},
 'refrigeracion-comercial':{eyebrow:'SOLUCIONES PARA NEGOCIOS',headline:'La refrigeración de tu negocio no puede detenerse.',sub:'Solicita atención para cuartos fríos, vitrinas, congeladores comerciales, máquinas de hielo y sistemas industriales.',benefits:['Equipos comerciales e industriales','Diagnóstico y mantenimiento','Atención según cobertura y capacidad'],steps:['Describe el equipo y operación','Evaluamos alcance y ubicación','Coordinamos atención especializada']},
 'mantenimiento-empresarial':{eyebrow:'PLANES PARA EMPRESAS',headline:'Anticípate a las fallas con mantenimiento programado.',sub:'Cuéntanos sobre tus instalaciones y equipos para preparar una propuesta de mantenimiento preventivo.',benefits:['Visitas programadas','Planes preventivos recurrentes','Registro y seguimiento de equipos'],steps:['Registra tu empresa y equipos','Revisamos tus necesidades','Coordinamos una propuesta']},
};
const WHATSAPP='573189517239';
const whatsappMessages={
 'reparacion-lavadoras':'Hola, buenas. Necesito ayuda con la reparación de una lavadora. ¿Me pueden orientar? Quisiera contarles qué falla presenta y coordinar una revisión. Gracias.',
 'reparacion-neveras':'Hola, buenas. Necesito servicio técnico para una nevera o congelador. ¿Me pueden ayudar? Quisiera explicarles qué está pasando y coordinar una revisión. Gracias.',
 'aires-acondicionados':'Hola, buenas. Necesito ayuda con un aire acondicionado. Quisiera consultar por el servicio de instalación, reparación o mantenimiento y coordinar la atención. Gracias.',
 'refrigeracion-comercial':'Hola, buenas. Necesito atención para un equipo de refrigeración comercial o industrial. ¿Podemos conversar sobre el equipo, la ubicación y el tipo de servicio que requiero? Gracias.',
 'mantenimiento-empresarial':'Hola, buenas. Estoy interesado en un servicio de mantenimiento para los equipos de mi empresa. Quisiera conversar sobre las instalaciones y coordinar una evaluación o propuesta. Gracias.'
};
const serviceDefaults={
 'reparacion-lavadoras':{equipment:'Lavadora',service_type:'Reparación'},
 'reparacion-neveras':{equipment:'Nevera o congelador',service_type:'Reparación'},
 'aires-acondicionados':{equipment:'Aire acondicionado',service_type:'Reparación / mantenimiento / instalación'},
 'refrigeracion-comercial':{equipment:'Equipo de refrigeración comercial o industrial',service_type:'Diagnóstico / mantenimiento / reparación'},
 'mantenimiento-empresarial':{equipment:'Equipos de la empresa',service_type:'Mantenimiento preventivo'}
};
const serviceNames={
 'reparacion-lavadoras':'Reparación de lavadoras',
 'reparacion-neveras':'Reparación de neveras y congeladores',
 'aires-acondicionados':'Aires acondicionados',
 'refrigeracion-comercial':'Refrigeración comercial e industrial',
 'mantenimiento-empresarial':'Mantenimiento empresarial'
};
const whatsappUrl=slug=>'https://wa.me/'+WHATSAPP+'?text='+encodeURIComponent(whatsappMessages[slug]||'Hola, quisiera información sobre sus servicios. Gracias.');
async function submitRequest(payload){const response=await fetch(apiUrl('/api/public/request'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'No se pudo registrar la solicitud.');return data}
export default function ServiceLanding({slug}){
 const [service,setService]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[sent,setSent]=useState(null);
 const [form,setForm]=useState({customer_name:'',phone:'',city:'',address:'',equipment:'',service_type:'',description:''});
 const theme=content[slug]||content['reparacion-lavadoras'];
 useEffect(()=>{let live=true;fetch(apiUrl('/api/services')).then(r=>r.json().then(d=>({ok:r.ok,data:d}))).then(({ok,data})=>{if(!live)return;if(!ok)throw new Error('No se pudo cargar el catálogo.');const found=(data.services||[]).find(item=>item.slug===slug);if(!found)throw new Error('Este servicio no está disponible actualmente.');setService(found);setForm(v=>({...v,...(serviceDefaults[slug]||{equipment:found.equipment,service_type:found.service_type})}))}).catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[slug]);
 const Icon=icons[service?.icon]||Wrench;
 const serviceName=serviceNames[slug]||service?.name||'este servicio';
 const submit=async(e,extra={})=>{e.preventDefault();if(!service)return;setBusy(true);setError('');try{const d=await submitRequest({...form,...extra,service_slug:service.slug,source_page:window.location.pathname});setSent({...d.request,tracking_token:d.tracking_token});setForm(v=>({...v,customer_name:'',phone:'',city:'',address:'',description:''}))}catch(e){setError(e.message)}finally{setBusy(false)}};
 if(slug==='alquiler-lavadoras')return <RentalLaundryLanding loading={loading} service={service} error={error} busy={busy} form={form} setForm={setForm} onSubmit={submit} sent={sent} setSent={setSent}/>;
 return <main className="service-page" style={{'--service-accent':service?.color||'#0f766e'}}>
  {loading?<div className="service-state">Cargando servicio…</div>:!service?<div className="service-state"><h1>Servicio no disponible</h1><p>{error}</p><a href="/">Volver a Refrigeración 360</a></div>:<>
   {slug==='reparacion-lavadoras'?<section className="washer-repair-hero">
    <div className="washer-repair-copy">
     <div className="washer-repair-brand"><span><Snowflake size={35}/></span><div><b>Refrigeración <strong>360°</strong></b><small>SERVICIO TÉCNICO ESPECIALIZADO</small></div></div>
     <span className="washer-repair-eyebrow">SERVICIO TÉCNICO ESPECIALIZADO</span>
     <h1>Mantenimiento y reparación <em>de lavadoras.</em></h1>
     <p className="washer-repair-secondary">Tu lavadora puede volver a funcionar.</p>
     <p>Atendemos diagnóstico, mantenimiento y reparación de lavadoras. Cuéntanos la falla, la marca y tu ubicación para coordinar el servicio.</p>
     <a href={whatsappUrl(slug)} target="_blank" rel="noreferrer" className="washer-repair-wa"><MessageCircle size={27}/> <span>Solicitar por WhatsApp</span><ArrowRight size={25}/></a>
     <div className="washer-repair-points"><span><ShieldCheck/> Atención coordinada</span><span><MapPin/> Cobertura por zonas</span><span><Clock/> Seguimiento</span></div>
    </div>
    <div className="washer-repair-visual" aria-label="Ilustración de lavadora para servicio de mantenimiento y reparación">
     <div className="washer-repair-visual-glow"/>
     <div className="washer-repair-machine-card">
      <div className="washer-repair-machine-head"><span>REFRIGERACIÓN 360°</span><Wrench size={18}/></div>
      <div className="washer-repair-machine-body"><div className="washer-repair-machine-controls"><i/><i/><i/></div><div className="washer-repair-machine-door"><WashingMachine size={112} strokeWidth={1.1}/></div></div>
      <div className="washer-repair-machine-caption"><b>Servicio técnico de lavadoras</b><small>Mantenimiento · Diagnóstico · Reparación</small></div>
     </div>
     <div className="washer-repair-visual-tag washer-repair-tag-one"><Wrench/><span><b>Reparación</b><small>Solución de fallas</small></span></div>
     <div className="washer-repair-visual-tag washer-repair-tag-two"><ShieldCheck/><span><b>Mantenimiento</b><small>Cuidado preventivo</small></span></div>
    </div>
    <a href={whatsappUrl(slug)} target="_blank" rel="noreferrer" className="washer-repair-mobile-wa"><MessageCircle/> SOLICITAR POR WHATSAPP <ArrowRight/></a>
   </section>:<section className="service-hero">
    <div className="service-hero-copy"><span className="service-eyebrow"><i/> {theme.eyebrow}</span><h1>{theme.headline}</h1><p>{theme.sub}</p><div className="service-hero-actions"><a href={whatsappUrl(slug)} target="_blank" rel="noreferrer" className="service-cta service-whatsapp-cta"><MessageCircle size={20}/> Solicitar por WhatsApp <ArrowRight size={19}/></a><span><ShieldCheck size={17}/> Solicitud directa y seguimiento</span></div><div className="service-trust-row"><span><CheckCircle2/> Atención coordinada</span><span><MapPin/> Cobertura por zonas</span><span><Clock/> Seguimiento</span></div></div>
    <div className="service-visual"><div className="service-orbit orbit-one"/><div className="service-orbit orbit-two"/><div className="service-art-glow"/><div className="service-machine"><div className="service-machine-top"><span/><span/><span/></div><div className="service-machine-face"><Icon size={112} strokeWidth={1.15}/></div><div className="service-machine-foot"/></div><div className="service-float-card"><span><CheckCircle2 size={17}/></span><div><b>Solicitud especializada</b><small>Clasificada por servicio</small></div></div><div className="service-snow"><Snowflake size={46}/></div></div>
   </section>}
   <section className="service-benefits"><div className="service-section-title"><span>REFRIGERACIÓN 360°</span><h2>Una solución enfocada en lo que necesitas</h2><p>{service.description}</p></div><div className="service-benefit-grid">{theme.benefits.map((item,i)=><article key={item}><span>{i===0?<ShieldCheck/>:i===1?<Wrench/>:<Clock/>}</span><b>{item}</b><small>Servicio gestionado desde nuestro centro de operaciones.</small></article>)}</div></section>
   <section className="service-process"><div><span className="service-eyebrow">ASÍ FUNCIONA</span><h2>Solicitar es sencillo</h2><p>Tu solicitud llega con esta categoría identificada para que podamos gestionarla correctamente.</p></div><div className="service-steps">{theme.steps.map((step,i)=><article key={step}><i>0{i+1}</i><b>{step}</b></article>)}</div></section>
   <section className="service-request-section" id="solicitud"><div className="service-request-intro"><span className="service-eyebrow">EMPECEMOS</span><h2>Solicita {serviceName.toLowerCase()}</h2><p>Completa tus datos. Nuestro equipo recibirá tu solicitud con la categoría <b>{serviceName}</b>.</p><div className="service-category-pill"><Icon size={21}/><span><b>{serviceName}</b><small>La categoría se asigna automáticamente</small></span></div><small className="service-privacy">Tus datos se utilizarán únicamente para gestionar y dar seguimiento a esta solicitud.</small></div>
    <form className="service-form" onSubmit={submit}><div className="service-form-heading"><h3>Datos de tu solicitud</h3><span>Formulario seguro</span></div><label>Nombre completo<input required minLength="2" maxLength="120" value={form.customer_name} onChange={e=>setForm({...form,customer_name:e.target.value})} placeholder="¿Cómo te llamas?"/></label><div className="service-form-grid"><label>WhatsApp / Teléfono<input required minLength="6" maxLength="40" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} placeholder="Tu número de contacto"/></label><label>Ciudad o municipio<input required minLength="2" maxLength="120" value={form.city} onChange={e=>setForm({...form,city:e.target.value})} placeholder="Ej. Aguachica"/></label></div><label>Dirección del servicio<input required minLength="5" maxLength="300" value={form.address} onChange={e=>setForm({...form,address:e.target.value})} placeholder="Barrio, calle, número o indicaciones"/></label><label>Equipo<input value={form.equipment} readOnly/></label><label>Cuéntanos qué necesitas<textarea required minLength="10" maxLength="1200" value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="Describe el servicio, la falla o lo que necesitas…"/></label>{error&&<div className="service-error">{error}</div>}<button disabled={busy} className="service-submit">{busy?'Enviando solicitud…':'Enviar solicitud'} <ArrowRight size={18}/></button><small>Al enviar, tu pedido se registra en el sistema y queda asociado a esta página.</small></form>
   </section>
   <footer className="service-footer"><a href="/">← Volver a la página principal</a><span>Refrigeración 360° · Tu talento, nuestro motor</span></footer>
   {sent&&<div className="service-success-overlay"><section><span><CheckCircle2 size={32}/></span><h2>¡Solicitud recibida!</h2><p>Tu solicitud <b>{sent.code}</b> quedó registrada como <b>{serviceName}</b>.</p><p>Conserva este código para consultar el seguimiento desde nuestra página principal.</p><a href={'/?seguimiento='+encodeURIComponent(sent.tracking_token||'')}>Volver al inicio</a><button onClick={()=>setSent(null)}>Cerrar</button></section></div>}
  </>}
 </main>
}
