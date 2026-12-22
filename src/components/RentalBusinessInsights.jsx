import React,{useCallback,useEffect,useMemo,useState} from 'react';
import {apiUrl} from '../lib/api-url.js';
import {Activity,BarChart3,CalendarDays,Clock3,Coins,RefreshCw,TrendingUp,Users,WashingMachine,CheckCircle2,AlertTriangle,PackageCheck} from 'lucide-react';
import './RentalBusinessInsights.css';
const money=n=>new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0}).format(Number(n)||0);
const count=n=>new Intl.NumberFormat('es-CO').format(Number(n)||0);
async function get(path){const r=await fetch(apiUrl('/api'+path),{credentials:'include'});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'No fue posible cargar las estadísticas del negocio.');return d}
function Bars({items,label}){const max=Math.max(1,...items.map(x=>Number(x.actual)||0));return <div className="rbi-bars">{items.map((x,i)=><div className="rbi-bar" key={x.date||x.month||x.label}><div><span>{x.label}</span><b>{count(x.actual)}</b></div><i><em style={{width:(Number(x.actual)||0)/max*100+'%'}}/></i></div>)}</div>}
function Card({icon:Icon,title,subtitle,items}){const total=items.reduce((a,x)=>a+(Number(x.actual)||0),0),peak=items.reduce((a,x)=>!a||x.actual>a.actual?x:a,null);return <article className="rbi-card"><header><span className="rbi-card-icon"><Icon size={18}/></span><div><h3>{title}</h3><p>{subtitle}</p></div></header><Bars items={items}/><footer><b>{count(total)}</b><span>alquileres registrados</span>{peak&&<span>Pico: {peak.label} · {peak.actual}</span>}</footer></article>}
export default function RentalBusinessInsights(){
 const [businesses,setBusinesses]=useState([]),[businessId,setBusinessId]=useState(''),[data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const refresh=useCallback(async(id=businessId)=>{if(!id){setData(null);setLoading(false);return}setLoading(true);setError('');try{const d=await get('/rentals/analytics?business_id='+encodeURIComponent(id));setData(d)}catch(e){setError(e.message)}finally{setLoading(false)}},[businessId]);
 useEffect(()=>{let live=true;get('/rentals/businesses').then(d=>{if(!live)return;const list=(d.businesses||[]).filter(b=>b.active!==false);setBusinesses(list);if(list.length)setBusinessId(current=>current||list[0].id);else setLoading(false)}).catch(e=>{if(live){setError(e.message);setLoading(false)}});return()=>{live=false}},[]);
 useEffect(()=>{if(!businessId)return;refresh(businessId);const timer=setInterval(()=>refresh(businessId),30000);return()=>clearInterval(timer)},[businessId]);
 const k=data?.kpis||{},periods=data?.periods||{};
 return <section className="rental-business-insights">
  <div className="rbi-hero"><div><span>INTELIGENCIA POR EMPRESA VINCULADA</span><h2>Analítica del negocio de alquiler</h2><p>Indicadores y tendencias exclusivos de cada empresa de alquiler de lavadoras.</p><small><i/>{loading?'Sincronizando datos reales':data?'Actualizado '+new Date(data.generated_at).toLocaleTimeString('es-CO'):'Selecciona una empresa'}</small></div><button type="button" onClick={()=>refresh()} disabled={loading||!businessId}><RefreshCw size={16}/> Actualizar</button></div>
  <div className="rbi-select"><label htmlFor="rbi-business">Empresa vinculada</label><select id="rbi-business" value={businessId} onChange={e=>setBusinessId(e.target.value)}><option value="">Seleccionar empresa</option>{businesses.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
  {error&&<div className="rbi-error"><AlertTriangle size={17}/>{error}</div>}
  {!businesses.length&&!loading?<div className="rbi-empty">No hay empresas de alquiler vinculadas a esta organización.</div>:null}
  {data&&<><div className="rbi-kpis">
   <article><span><PackageCheck/></span><div><small>Alquileres registrados</small><strong>{count(k.orders)}</strong><em>{count(k.active)} activos ahora</em></div></article>
   <article><span><CheckCircle2/></span><div><small>Alquileres finalizados</small><strong>{count(k.completed)}</strong><em>{count(k.cancelled)} cancelados</em></div></article>
   <article><span><Coins/></span><div><small>Valor generado</small><strong>{money(k.total_value)}</strong><em>Alquileres no cancelados</em></div></article>
   <article><span><Coins/></span><div><small>Dinero recaudado</small><strong>{money(k.collected_value)}</strong><em>{count(k.paid)} pagos marcados como pagados</em></div></article>
   <article><span><Users/></span><div><small>Clientes atendidos</small><strong>{count(k.customers)}</strong><em>{count(k.repeat_customers)} clientes recurrentes</em></div></article>
   <article><span><Clock3/></span><div><small>Duración media contratada</small><strong>{Number(k.average_hours||0).toFixed(1)} h</strong><em>Por alquiler registrado</em></div></article>
   <article><span><WashingMachine/></span><div><small>Lavadoras en inventario</small><strong>{count(k.machines)}</strong><em>{count(k.in_use)} en uso · {count(k.available)} disponibles</em></div></article>
   <article><span><Activity/></span><div><small>Disponibilidad del inventario</small><strong>{k.machines?Math.round(k.available/k.machines*100)+'%':'—'}</strong><em>{count(k.maintenance)} en mantenimiento</em></div></article>
  </div>
  <div className="rbi-grid"><Card icon={Clock3} title="Actividad por hora · hoy" subtitle="Cantidad de alquileres recibidos en cada hora de hoy." items={periods.today||[]}/><Card icon={CalendarDays} title="Actividad diaria · esta semana" subtitle="Comparación de lunes a domingo." items={periods.week||[]}/><Card icon={CalendarDays} title="Actividad por semana · últimas 12 semanas" subtitle="Evolución semanal para identificar temporadas de mayor demanda." items={periods.weeks||[]}/><Card icon={TrendingUp} title="Actividad diaria · este mes" subtitle="Alquileres registrados por día del mes." items={periods.month||[]}/><Card icon={BarChart3} title="Actividad mensual · últimos 12 meses" subtitle="Evolución de la demanda a lo largo del año." items={periods.year||[]}/></div>
  <article className="rbi-card rbi-machine-card"><header><span className="rbi-card-icon"><WashingMachine size={18}/></span><div><h3>Lavadoras con mayor rotación</h3><p>Equipos que más alquileres han acumulado en los últimos 400 días.</p></div></header>{(data.top_machines||[]).length?data.top_machines.map((m,i)=><div className="rbi-machine-row" key={m.name}><b>{i+1}</b><strong>{m.name}</strong><span>{count(m.count)} alquileres</span><em>{money(m.revenue)}</em></div>):<p className="rbi-empty">Todavía no hay alquileres vinculados a lavadoras.</p>}</article>
  <div className="rbi-foot"><span><Activity size={15}/> Datos consultados directamente desde las órdenes, pagos e inventario de esta empresa.</span><span>Sincronización automática cada 30 segundos.</span></div></>}
 </section>
}