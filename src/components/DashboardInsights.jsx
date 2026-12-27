import React,{useCallback,useEffect,useState} from 'react';
import {apiUrl} from '../lib/api-url.js';
import {cacheKeyForUser,readPersistentCache,writePersistentCache} from '../lib/persistent-cache.js';
import {Activity,CalendarDays,Clock3,RefreshCw,TrendingUp,BrainCircuit,Target,BarChart3} from 'lucide-react';
import './DashboardInsights.css';

const fmt=n=>new Intl.NumberFormat('es-CO').format(Number(n)||0);
const fetchData=async(global=false)=>{const r=await fetch(apiUrl(global?'/api/platform/analytics/dashboard':'/api/analytics/dashboard'),{credentials:'include'});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'No fue posible cargar las estadísticas.');return d};

function Bars({items,forecast=false,compact=false}){
 const max=Math.max(1,...items.flatMap(x=>[Number(x.actual)||0,forecast?Number(x.predicted)||0:0]));
 const width=640,height=170,pad=12,slot=(width-pad*2)/Math.max(items.length,1),bar=Math.max(3,Math.min(compact?16:24,slot*(forecast?.27:.56)));
 return <svg className="di-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Gráfica de barras de solicitudes">
  {[0,1,2,3].map(i=><line key={i} x1={pad} x2={width-pad} y1={height-25-i*42} y2={height-25-i*42} className="di-gridline"/>)}
  {items.map((x,i)=>{const cx=pad+slot*i+slot/2,ah=(Number(x.actual)||0)/max*125,ph=(Number(x.predicted)||0)/max*125;return <g key={x.date||x.label}>
   {x.actual!==null&&<rect x={cx-(forecast?bar+2:bar/2)} y={height-25-ah} width={bar} height={Math.max(ah,Number(x.actual)>0?2:0)} rx="4" className="di-bar-actual"/>}
   {forecast&&x.predicted!==null&&<rect x={cx+2} y={height-25-ph} width={bar} height={Math.max(ph,Number(x.predicted)>0?2:0)} rx="4" className="di-bar-predicted"/>}
   {(items.length<=12||i%Math.ceil(items.length/12)===0||i===items.length-1)&&<text x={cx} y={height-7} textAnchor="middle" className="di-axis-label">{x.label}</text>}
  </g>})}
 </svg>
}

function Trend({items}){
 const values=items.map(x=>Number(x.actual)||0),max=Math.max(1,...values),w=640,h=170,p=18;
 const points=values.map((v,i)=>[p+(items.length<=1?0:i*(w-p*2)/(items.length-1)),h-28-(v/max)*122]);
 const path=points.map((pt,i)=>(i?'L':'M')+pt[0]+','+pt[1]).join(' ');
 const area=path+` L ${points.at(-1)?.[0]||p},${h-28} L ${points[0]?.[0]||p},${h-28} Z`;
 return <svg className="di-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Gráfica de tendencia de solicitudes">
  {[0,1,2,3].map(i=><line key={i} x1={p} x2={w-p} y1={h-28-i*40} y2={h-28-i*40} className="di-gridline"/>)}
  <path d={area} className="di-area"/><path d={path} className="di-line"/>
  {points.map((pt,i)=><circle key={i} cx={pt[0]} cy={pt[1]} r="3.5" className="di-dot"/>)}
  {items.map((x,i)=><text key={x.date||x.month||x.label} x={points[i]?.[0]||p} y={h-7} textAnchor="middle" className="di-axis-label">{items.length<=12||i%Math.ceil(items.length/12)===0||i===items.length-1?x.label:''}</text>)}
 </svg>
}

function Card({icon:Icon,title,subtitle,items,type='bars',forecast=false,empty=false,tag}){
 const total=items.reduce((a,x)=>a+(Number(x.actual)||0),0);
 const observed=items.filter(x=>x.actual!==null&&x.actual!==undefined);const peak=observed.reduce((best,x)=>!best||Number(x.actual)>Number(best.actual)?x:best,null);
 return <section className="di-card">
  <div className="di-card-head"><div className="di-card-icon"><Icon size={19}/></div><div className="di-card-title"><h3>{title}</h3><p>{subtitle}</p></div>{tag&&<span className="di-tag">{tag}</span>}</div>
  <div className="di-chart-wrap">{empty?<div className="di-empty"><BarChart3 size={25}/><b>Historial todavía insuficiente</b><span>Los datos aparecerán automáticamente a medida que registres servicios.</span></div>:type==='line'?<Trend items={items}/>:<Bars items={items} forecast={forecast} compact={items.length>12}/>}</div>
  <div className="di-card-foot"><span><b>{fmt(total)}</b> solicitudes registradas</span>{peak&&<span>Pico real: <b>{peak.label}</b></span>}</div>
  {forecast&&<div className="di-legend"><span><i className="di-legend-actual"/> Real</span><span><i className="di-legend-predicted"/> Predicción</span></div>}
 </section>
}

export default function DashboardInsights({global=false,user}){
 const cacheKey=cacheKeyForUser(user,global?'dashboard-insights-global':'dashboard-insights');
 const [cacheSeed]=useState(()=>readPersistentCache(cacheKey));
 const [data,setData]=useState(()=>cacheSeed?.data||null),[busy,setBusy]=useState(()=>!cacheSeed?.data),[error,setError]=useState('');
 const refresh=useCallback(async()=>{const cached=readPersistentCache(cacheKey);if(cached?.data)setData(cached.data);setBusy(!cached?.data);try{const d=await fetchData(global);setData(d);writePersistentCache(cacheKey,{data:d,savedAt:Date.now()});setError('')}catch(e){setError(e.message)}finally{setBusy(false)}},[global,cacheKey]);
 useEffect(()=>{refresh();const id=setInterval(refresh,60000);return()=>clearInterval(id)},[refresh]);
 const p=data?.prediction||{},periods=data?.periods||{};
 const peakText=p.peakHour? `Mayor demanda prevista alrededor de las ${p.peakHour}.`:'Aún no hay historial suficiente para estimar la demanda.';
 const accuracyLabel=global?fmt(data?.summary?.organizations):Number(p.evaluatedForecasts)>0?`${Number(p.accuracy).toFixed(1)}%`:'En aprendizaje';
 const yearEmpty=!data?.data?.hasYearHistory;
 return <section className={`dashboard-intelligence${global?' dashboard-intelligence--global':''}`}>
  <div className="di-heading"><div><span className="di-eyebrow"><BrainCircuit size={14}/> {global?'INTELIGENCIA GLOBAL · SÚPER ADMINISTRADOR':'INTELIGENCIA DE NEGOCIO'}</span><h2>{global?'Así se mueve Refrigeración 360°':'Así se mueve tu empresa'}</h2><p>{global?'Actividad consolidada de todas las empresas registradas, servicios y alquileres de la plataforma.':'Actividad real, tendencias y demanda estimada a partir de tus servicios y alquileres.'}</p></div><button type="button" className="di-refresh" onClick={refresh} disabled={busy}><RefreshCw size={15} className={busy?'di-spin':''}/> Actualizar</button></div>
  {error&&<div className="di-error">{error}</div>}
  {global&&data?.summary&&<div className="di-global-kpis">
   <article><small>Pedidos de servicio</small><b>{fmt(data.summary.service_orders)}</b></article>
   <article><small>Alquileres registrados</small><b>{fmt(data.summary.rental_orders)}</b></article>
   <article><small>Total de solicitudes</small><b>{fmt(data.summary.total_orders)}</b></article>
   <article><small>Organizaciones registradas</small><b>{fmt(data.summary.organizations)}</b></article>
  </div>}
  <div className="di-insight-strip">
   <article className="di-ai-insight"><div className="di-ai-icon"><BrainCircuit size={20}/></div><div><small>LECTURA INTELIGENTE</small><b>{global?'Visión global de todas las organizaciones y sus solicitudes.':peakText}</b><span>{global?'Datos consolidados de toda la plataforma':'Modelo estacional adaptativo · '+(p.confidence==='media'?'confianza media':p.confidence==='inicial'?'confianza inicial':'confianza baja')}</span></div></article>
   <article><Target size={18}/><small>{global?'Organizaciones incluidas':'Ajuste observado'}</small><b>{accuracyLabel}</b><span>{global?'Empresas con datos dentro de la plataforma':fmt(p.evaluatedForecasts)+' predicciones evaluadas'}</span></article>
   <article><Activity size={18}/><small>{global?'Empresas de alquiler activas':'Error medio'}</small><b>{global?fmt(data?.summary?.rental_businesses):Number(p.evaluatedForecasts)>0?Number(p.mae).toFixed(2):'—'}</b><span>{global?'Unidades de negocio registradas': 'Solicitudes de diferencia por hora'}</span></article>
  </div>
  <div className="di-card-list">
   <Card icon={Clock3} title="Hoy · Evolución por hora" subtitle={global?'Solicitudes recibidas hoy en todas las empresas.':'Servicios y alquileres recibidos, con demanda prevista para las horas restantes.'} items={periods.today||[]} forecast={!global} tag="HOY"/>
   <Card icon={CalendarDays} title="Esta semana" subtitle={global?'Comparación de solicitudes de todas las empresas, de lunes a domingo.':'Comparación de servicios y alquileres de lunes a domingo.'} items={periods.week||[]} tag="7 DÍAS"/>
   <Card icon={TrendingUp} title="Este mes" subtitle={global?'Evolución diaria de solicitudes de toda la plataforma.':'Evolución diaria de servicios y alquileres registrados.'} items={periods.month||[]} type="line" tag="MES ACTUAL"/>
   <Card icon={BarChart3} title="Últimos 12 meses" subtitle={global?'Comportamiento mensual de todas las empresas y categorías.':'Comportamiento mensual del volumen de solicitudes de todas las categorías.'} items={periods.year||[]} empty={yearEmpty} tag="12 MESES"/>
  </div>
  {global&&data?.companies?.length>0&&<section className="di-global-companies">
   <div><span>ALCANCE GLOBAL</span><h3>Actividad por organización</h3><p>Comparación de solicitudes registradas en cada empresa.</p></div>
   <div className="di-global-company-list">{data.companies.map(company=><article key={company.id}><b>{company.name}</b><span>Servicios <strong>{fmt(company.service_orders)}</strong></span><span>Alquileres <strong>{fmt(company.rental_orders)}</strong></span></article>)}</div>
  </section>}
  <div className="di-model-note"><BrainCircuit size={16}/><span>{global?'Esta vista suma los pedidos de servicio y alquileres de todas las organizaciones. Los datos de cada empresa permanecen aislados para sus administradores; esta cuenta tiene permiso global independiente.':'El sistema guarda cada pronóstico horario, lo compara con los servicios que realmente entran y ajusta gradualmente la estimación. '+(Number(p.evaluatedForecasts)>0?'Ya hay resultados reales para evaluar el modelo.':'El modelo comenzará a evaluarse cuando se completen las primeras horas pronosticadas.')}</span></div>
 </section>
}
