import React from 'react';
import {AirVent, WashingMachine, Refrigerator, Snowflake, Wrench, Building2, ArrowUpRight, ShieldCheck} from 'lucide-react';
import './ServiceHub.css';

const services = [
  {slug:'aires-acondicionados',title:'Aires acondicionados',subtitle:'Reparación, instalación y mantenimiento',image:'https://images.unsplash.com/photo-1631545806609-3d7f3f3f4c1a?auto=format&fit=crop&w=1000&q=85',Icon:AirVent},
  {slug:'reparacion-lavadoras',title:'Reparación de lavadoras',subtitle:'Diagnóstico y servicio técnico',image:'https://images.unsplash.com/photo-1626806787461-102c1bfaaea1?auto=format&fit=crop&w=1000&q=85',Icon:WashingMachine},
  {slug:'alquiler-lavadoras',title:'Alquiler de lavadoras',subtitle:'Entregas, alquileres y recogidas',image:'https://images.unsplash.com/photo-1624372635290-bc8c6a9bcbf4?auto=format&fit=crop&w=1000&q=85',Icon:WashingMachine},
  {slug:'reparacion-neveras',title:'Neveras y congeladores',subtitle:'Reparación y mantenimiento',image:'https://images.unsplash.com/photo-1584568694244-14fbdf83bd30?auto=format&fit=crop&w=1000&q=85',Icon:Refrigerator},
  {slug:'refrigeracion-comercial',title:'Refrigeración comercial',subtitle:'Cuartos fríos y equipos comerciales',image:'https://images.unsplash.com/photo-1581092160562-40aa08e78837?auto=format&fit=crop&w=1000&q=85',Icon:Snowflake},
  {slug:'mantenimiento-empresarial',title:'Mantenimiento empresarial',subtitle:'Planes y atención para empresas',image:'https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=1000&q=85',Icon:Building2}
];

export default function ServiceHub({onSelect,onManage,services:visibleServices=services,allowedSlugs,onClose,compact=false}){
 return <section className={"service-hub"+(compact?" service-hub-picker":"")}>
  <header className="service-hub-heading">{onClose&&<button type="button" className="service-hub-close" onClick={onClose} aria-label="Cerrar selección">×</button>}
   <div className="service-hub-kicker"><ShieldCheck size={15}/> SUPERADMINISTRACIÓN · REFRIGERACIÓN 360°</div>
   <h2>¿Qué servicio deseas gestionar?</h2>
   <p>Selecciona una unidad para crear solicitudes y supervisar su operación.</p>
  </header>
  <div className="service-hub-grid">
   {visibleServices.filter(item=>!allowedSlugs||allowedSlugs.includes(item.slug)).map(({slug,title,subtitle,image,Icon})=><button type="button" className="service-hub-card" key={slug} onClick={()=>onSelect(slug)} style={{'--service-image':`url("${image}")`}}>
    <span className="service-hub-photo" aria-hidden="true"/>
    <span className="service-hub-shade" aria-hidden="true"/>
    <span className="service-hub-icon"><Icon size={23}/></span>
    <span className="service-hub-copy"><b>{title}</b><small>{subtitle}</small></span>
    <span className="service-hub-arrow"><ArrowUpRight size={19}/></span>
   </button>)}
  </div>
  {onManage&&<button type="button" className="service-hub-manage" onClick={onManage}><Wrench size={18}/> Administrar catálogo y unidades de servicio <ArrowUpRight size={17}/></button>}
 </section>;
}
