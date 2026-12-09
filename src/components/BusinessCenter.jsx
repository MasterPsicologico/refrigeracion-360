import React,{useEffect,useState} from 'react';
import {Building2,Plus,RefreshCw,FileText,BookOpen,Wrench,Upload,Trash2,Save,ChevronDown} from 'lucide-react';
import {extractDocumentText} from '../lib/extractDocumentText.js';

async function businessApi(path, options={}) {
  const response = await fetch('/api'+path, {
    ...options, credentials:'include',
    headers:{'Content-Type':'application/json',...(options.headers||{})}
  });
  const raw=await response.text();
  let data={};
  try{data=raw?JSON.parse(raw):{}}catch{throw new Error('El servidor devolvió una respuesta no válida.')}
  if(!response.ok)throw new Error(data.error||'No se pudo completar la operación.');
  return data;
}

export default function BusinessCenter(){
 const [businesses,setBusinesses]=useState([]),[selected,setSelected]=useState(''),[services,setServices]=useState([]),[documents,setDocuments]=useState([]);
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [newBusiness,setNewBusiness]=useState({name:'',industry:'',description:'',routing_keywords:''});
 const [service,setService]=useState({name:'',category:'General',description:'',price:''});
 const [document,setDocument]=useState({title:'',category:'General',file:null});
 const [profile,setProfile]=useState({name:'',industry:'',description:'',greeting:'',fallback_message:'',routing_keywords:''});
 const active=businesses.find(item=>item.id===selected);

 async function refreshBusinesses(preferred){
  setLoading(true);setError('');
  try{
   const data=await businessApi('/businesses');
   const rows=data.businesses||[];setBusinesses(rows);
   const id=preferred||selected||rows[0]?.id||'';
   setSelected(id);
   if(id){const current=rows.find(item=>item.id===id);if(current)setProfile({name:current.name||'',industry:current.industry||'',description:current.description||'',greeting:current.greeting||'',fallback_message:current.fallback_message||'',routing_keywords:(current.routing_keywords||[]).join(', ')})}
  }catch(e){setError(e.message)}finally{setLoading(false)}
 }
 async function refreshDetails(id=selected){
  if(!id)return;
  try{
   const [s,k,b]=await Promise.all([
    businessApi('/businesses/'+id+'/services'),
    businessApi('/businesses/'+id+'/knowledge'),
    businessApi('/businesses/'+id)
   ]);
   setServices(s.services||[]);setDocuments(k.documents||[]);
   setProfile({name:b.business.name||'',industry:b.business.industry||'',description:b.business.description||'',greeting:b.business.greeting||'',fallback_message:b.business.fallback_message||'',routing_keywords:(b.business.routing_keywords||[]).join(', ')});
  }catch(e){setError(e.message)}
 }
 useEffect(()=>{refreshBusinesses()},[]);
 useEffect(()=>{if(selected)refreshDetails(selected)},[selected]);

 async function createBusiness(e){
  e.preventDefault();setSaving(true);setError('');setNotice('');
  try{
   const data=await businessApi('/businesses',{method:'POST',body:JSON.stringify({...newBusiness,routing_keywords:newBusiness.routing_keywords.split(',').map(x=>x.trim()).filter(Boolean)})});
   setNewBusiness({name:'',industry:'',description:'',routing_keywords:''});await refreshBusinesses(data.business.id);setNotice('Negocio creado. Ya tiene su espacio de información independiente.');
  }catch(e){setError(e.message)}finally{setSaving(false)}
 }
 async function saveProfile(e){
  e.preventDefault();if(!selected)return;setSaving(true);setError('');setNotice('');
  try{
   const keywords=profile.routing_keywords.split(',').map(x=>x.trim()).filter(Boolean);
   await businessApi('/businesses/'+selected,{method:'PATCH',body:JSON.stringify({...profile,routing_keywords:keywords})});
   await refreshBusinesses(selected);setNotice('Configuración del negocio guardada.');
  }catch(e){setError(e.message)}finally{setSaving(false)}
 }
 async function createService(e){
  e.preventDefault();if(!selected)return;setSaving(true);setError('');setNotice('');
  try{
   const editing=Boolean(service.id);
   await businessApi('/businesses/'+selected+'/services'+(editing?'?service_id='+encodeURIComponent(service.id):''),{
    method:editing?'PATCH':'POST',
    body:JSON.stringify({...service,price:service.price===''?null:Number(service.price)})
   });
   setService({name:'',category:'General',description:'',price:''});await refreshDetails();setNotice(editing?'Servicio actualizado.':'Servicio agregado al catálogo.');
  }catch(e){setError(e.message)}finally{setSaving(false)}
 }
 async function archiveService(id){
  if(!window.confirm('¿Desactivar este servicio?'))return;
  setSaving(true);setError('');setNotice('');
  try{await businessApi('/businesses/'+selected+'/services?service_id='+encodeURIComponent(id),{method:'DELETE'});await refreshDetails();setNotice('Servicio desactivado.')}catch(e){setError(e.message)}finally{setSaving(false)}
 }
 async function addDocument(e){
  e.preventDefault();if(!selected||!document.file)return;
  const fileInput=e.currentTarget.querySelector('input[type=file]');
  setSaving(true);setError('');setNotice('');
  try{
   const extracted=await extractDocumentText(document.file);
   await businessApi('/businesses/'+selected+'/knowledge',{method:'POST',body:JSON.stringify({
    title:document.title.trim()||document.file.name,category:document.category,
    source_name:document.file.name,content:extracted.text
   })});
   setDocument({title:'',category:'General',file:null});
   if(fileInput)fileInput.value='';
   await refreshDetails();setNotice('Documento procesado y guardado. Se extrajo texto de forma local antes de enviarlo al servidor.');
  }catch(e){setError(e.message)}finally{setSaving(false)}
 }
 async function archiveDocument(id){
  if(!window.confirm('¿Archivar este documento? Dejará de formar parte del conocimiento activo.'))return;
  setSaving(true);setError('');setNotice('');
  try{await businessApi('/businesses/'+selected+'/knowledge?document_id='+encodeURIComponent(id),{method:'DELETE'});await refreshDetails();setNotice('Documento archivado.')}catch(e){setError(e.message)}finally{setSaving(false)}
 }

 return <section className="panel business-center">
  <div className="panelhead"><div><h2><Building2 size={20}/> Centro de negocios</h2><p>Administra empresas, servicios y conocimiento independiente desde un solo panel.</p></div><button className="textbtn" onClick={()=>refreshBusinesses()}><RefreshCw size={15}/> Actualizar</button></div>
  {error&&<div className="error">{error}</div>}{notice&&<div className="successnotice">{notice}</div>}
  <div className="business-center-grid">
   <aside className="business-list-column">
    <h3>Mis negocios</h3>
    {loading?<p>Cargando negocios…</p>:businesses.map(item=><button type="button" key={item.id} className={'business-choice '+(selected===item.id?'selected':'')} onClick={()=>setSelected(item.id)}>
      <Building2 size={18}/><span><b>{item.name}</b><small>{item.industry||'General'} · {item.is_active?'Activo':'Inactivo'}</small></span><ChevronDown size={16}/>
    </button>)}
    {!loading&&!businesses.length&&<p>Aún no hay negocios configurados.</p>}
    <form className="business-create-form" onSubmit={createBusiness}>
     <h4><Plus size={16}/> Agregar negocio</h4>
     <label>Nombre del negocio<input required maxLength="120" value={newBusiness.name} onChange={e=>setNewBusiness({...newBusiness,name:e.target.value})} placeholder="Ej. Servicio técnico ABC"/></label>
     <label>Sector o categoría<input value={newBusiness.industry} onChange={e=>setNewBusiness({...newBusiness,industry:e.target.value})} placeholder="Ej. Belleza, tecnología, refrigeración"/></label>
     <label>Descripción<textarea value={newBusiness.description} onChange={e=>setNewBusiness({...newBusiness,description:e.target.value})} maxLength="3000"/></label>
     <label>Palabras clave para identificarlo<input value={newBusiness.routing_keywords} onChange={e=>setNewBusiness({...newBusiness,routing_keywords:e.target.value})} placeholder="marca, servicio, producto"/></label>
     <button className="primary full" disabled={saving}>{saving?'Guardando…':'Crear negocio'}</button>
    </form>
   </aside>
   <div className="business-detail-column">
    {!active?<div className="empty">Selecciona un negocio o crea uno nuevo.</div>:<>
     <div className="business-profile-heading"><div><span className="form-kicker">ESPACIO INDEPENDIENTE</span><h3>{active.name}</h3><p>{active.description||'Completa la descripción y las reglas de atención de este negocio.'}</p></div><span className="status green">Activo</span></div>
     <form className="business-subpanel" onSubmit={saveProfile}>
      <h4><Save size={16}/> Identidad y enrutamiento</h4>
      <label>Nombre del negocio<input required maxLength="120" value={profile.name} onChange={e=>setProfile({...profile,name:e.target.value})}/></label>
      <label>Sector o categoría<input maxLength="100" value={profile.industry} onChange={e=>setProfile({...profile,industry:e.target.value})}/></label>
      <label>Descripción<textarea maxLength="3000" value={profile.description} onChange={e=>setProfile({...profile,description:e.target.value})}/></label>
      <label>Saludo del asistente<textarea maxLength="1000" value={profile.greeting} onChange={e=>setProfile({...profile,greeting:e.target.value})} placeholder="Hola, gracias por comunicarte. ¿En qué podemos ayudarte?"/></label>
      <label>Palabras y nombres que permiten reconocer este negocio<input value={profile.routing_keywords} onChange={e=>setProfile({...profile,routing_keywords:e.target.value})} placeholder="separadas por comas"/></label>
      <label>Respuesta cuando no se conoce la información<textarea maxLength="1000" value={profile.fallback_message} onChange={e=>setProfile({...profile,fallback_message:e.target.value})}/></label>
      <button className="secondary" disabled={saving}>Guardar configuración</button>
     </form>
     <form className="business-subpanel" onSubmit={createService}>
      <h4><Wrench size={16}/> Catálogo de servicios</h4>
      <div className="formrow"><label>Servicio<input required value={service.name} onChange={e=>setService({...service,name:e.target.value})} placeholder="Nombre del servicio"/></label><label>Categoría<input value={service.category} onChange={e=>setService({...service,category:e.target.value})}/></label></div>
      <label>Descripción<textarea value={service.description} onChange={e=>setService({...service,description:e.target.value})}/></label>
      <label>Precio (COP)<input type="number" min="0" step="100" value={service.price} onChange={e=>setService({...service,price:e.target.value})} placeholder="Dejar vacío si depende de diagnóstico"/></label>
      <div className="business-service-actions"><button className="secondary" disabled={saving}>{service.id?"Guardar cambios":"Agregar servicio"}</button>{service.id&&<button type="button" className="textbtn" onClick={()=>setService({name:"",category:"General",description:"",price:""})}>Cancelar edición</button>}</div>
      <div className="business-record-list">{services.map(item=><div className="business-record" key={item.id}><Wrench size={16}/><span><b>{item.name}</b><small>{item.category} · {item.description}</small></span><strong>{item.price===null?'Consultar':new Intl.NumberFormat('es-CO',{style:'currency',currency:item.currency||'COP',maximumFractionDigits:0}).format(Number(item.price))}</strong><button type="button" className="textbtn" onClick={()=>setService({id:item.id,name:item.name,category:item.category,description:item.description,price:item.price===null?'':String(item.price)})}>Editar</button><button type="button" className="iconbtn" title="Desactivar servicio" onClick={()=>archiveService(item.id)}><Trash2 size={15}/></button></div>)}{!services.length&&<small>Aún no hay servicios registrados.</small>}</div>
     </form>
     <form className="business-subpanel" onSubmit={addDocument}>
      <h4><BookOpen size={16}/> Documentación y conocimiento</h4>
      <p>Sube documentos para que el asistente pueda consultar sus contenidos al responder. El texto se extrae en este dispositivo y se guarda asociado únicamente a este negocio.</p>
      <label>Nombre del documento (opcional)<input value={document.title} onChange={e=>setDocument({...document,title:e.target.value})} placeholder="Ej. Tarifas y garantías 2026"/></label>
      <label>Categoría<select value={document.category} onChange={e=>setDocument({...document,category:e.target.value})}><option>General</option><option>Servicios</option><option>Precios</option><option>Requisitos</option><option>Garantías</option><option>Políticas</option><option>Procedimientos</option><option>Preguntas frecuentes</option></select></label>
      <label className="business-file-drop"><Upload size={19}/><span>{document.file?document.file.name:'Seleccionar PDF, DOCX, CSV, TXT o MD'}</span><input type="file" accept=".pdf,.docx,.csv,.txt,.md" onChange={e=>setDocument({...document,file:e.target.files?.[0]||null})}/></label>
      <small>Máximo 12 MB y 80 páginas por PDF. Los documentos escaneados como imagen necesitan OCR, que se incorporará en otra fase.</small>
      <button className="primary" disabled={saving||!document.file}>{saving?'Procesando documento…':'Procesar y guardar documento'}</button>
      <div className="business-record-list"><h5>Documentos registrados</h5>{documents.map(item=><div className="business-record" key={item.id}><FileText size={17}/><span><b>{item.title}</b><small>{item.category} · {item.source_name||'Texto manual'} · {item.content_length.toLocaleString('es-CO')} caracteres</small></span><button type="button" className="iconbtn" title="Archivar documento" disabled={saving} onClick={()=>archiveDocument(item.id)}><Trash2 size={16}/></button></div>)}{!documents.length&&<small>Aún no se han cargado documentos.</small>}</div>
     </form>
    </>}
   </div>
  </div>
 </section>;
}
