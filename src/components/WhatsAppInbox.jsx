import React,{useEffect,useState} from 'react';
import {MessageCircle,RefreshCw,Send,UserRound,Building2,AlertCircle,CheckCircle2,Hand,ChevronRight} from 'lucide-react';

async function inboxApi(path,options={}){
 const response=await fetch('/api'+path,{...options,credentials:'include',headers:{'Content-Type':'application/json',...(options.headers||{})}});
 const raw=await response.text();let data={};try{data=raw?JSON.parse(raw):{}}catch{throw new Error('Respuesta no válida del servidor.')}
 if(!response.ok)throw new Error(data.error||'No se pudo completar la operación.');
 return data;
}

export default function WhatsAppInbox(){
 const [items,setItems]=useState([]),[businesses,setBusinesses]=useState([]),[selected,setSelected]=useState(''),[detail,setDetail]=useState(null),[messages,setMessages]=useState([]);
 const [loading,setLoading]=useState(true),[sending,setSending]=useState(false),[error,setError]=useState(''),[draft,setDraft]=useState('');
 async function refreshList(){
  try{const [c,b]=await Promise.all([inboxApi('/whatsapp/conversations'),inboxApi('/businesses')]);setItems(c.conversations||[]);setBusinesses(b.businesses||[])}catch(e){setError(e.message)}finally{setLoading(false)}
 }
 async function refreshDetail(id=selected){
  if(!id)return;
  try{const data=await inboxApi('/whatsapp/conversations/'+encodeURIComponent(id));setDetail(data.conversation);setMessages(data.messages||[])}catch(e){setError(e.message)}
 }
 useEffect(()=>{refreshList();const timer=setInterval(refreshList,8000);return()=>clearInterval(timer)},[]);
 useEffect(()=>{if(selected){
  setDetail(null);setMessages([]);
  inboxApi('/whatsapp/conversations/'+encodeURIComponent(selected),{method:'PATCH',body:JSON.stringify({mark_read:true})}).then(refreshList).catch(()=>{});
  refreshDetail(selected);const timer=setInterval(()=>refreshDetail(selected),5000);return()=>clearInterval(timer)
 }},[selected]);
 async function patchConversation(payload){
  if(!selected)return;
  try{await inboxApi('/whatsapp/conversations/'+encodeURIComponent(selected),{method:'PATCH',body:JSON.stringify(payload)});await refreshList();await refreshDetail();setError('')}catch(e){setError(e.message)}
 }
 async function sendMessage(e){
  e.preventDefault();if(!detail||!draft.trim())return;
  setSending(true);setError('');
  try{await inboxApi('/whatsapp/send',{method:'POST',body:JSON.stringify({to:detail.wa_id,body:draft.trim()})});setDraft('');await refreshDetail();await refreshList()}catch(e){setError(e.message)}finally{setSending(false)}
 }
 const selectedItem=items.find(item=>item.id===selected);
 return <section className="panel whatsapp-inbox">
  <div className="panelhead"><div><h2><MessageCircle size={20}/> Bandeja de WhatsApp</h2><p>Conversaciones centralizadas y clasificadas por negocio.</p></div><button className="textbtn" onClick={()=>{refreshList();refreshDetail()}}><RefreshCw size={15}/> Actualizar</button></div>
  {error&&<div className="error">{error}</div>}
  <div className="whatsapp-inbox-grid">
   <aside className="whatsapp-conversation-list">
    <h3>Conversaciones <span>{items.length}</span></h3>
    {loading?<p>Cargando conversaciones…</p>:items.map(item=><button type="button" key={item.id} className={'whatsapp-conversation-choice '+(selected===item.id?'selected':'')} onClick={()=>setSelected(item.id)}>
      <span className="whatsapp-avatar"><UserRound size={18}/></span><span className="whatsapp-conversation-copy"><b>{item.customer_name||item.phone_e164}</b><small>{item.business_name||'Negocio sin identificar'}</small><small>{item.last_message||'Sin mensaje de texto'}</small></span><span className="whatsapp-unread">{item.unread_count>0?item.unread_count:''}</span>
    </button>)}
    {!loading&&!items.length&&<p className="empty">Todavía no hay conversaciones. Cuando conectemos Meta aparecerán aquí.</p>}
   </aside>
   <div className="whatsapp-thread">
    {!selectedItem?<div className="whatsapp-empty-thread"><MessageCircle size={34}/><b>Selecciona una conversación</b><small>Podrás revisar mensajes, asignar el negocio y responder manualmente.</small></div>:<>
     <div className="whatsapp-thread-head"><div><b>{detail?.customer_name||selectedItem.customer_name||selectedItem.phone_e164}</b><small>{detail?.phone_e164||selectedItem.phone_e164}</small></div><span className="status green">{detail?.status||selectedItem.status}</span></div>
     <div className="whatsapp-routing-controls">
      <label>Negocio asociado<select value={detail?.business_id||selectedItem.business_id||''} onChange={e=>patchConversation({business_id:e.target.value||null})}><option value="">Sin asignar / requiere clasificación</option>{businesses.filter(x=>x.is_active).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <button className="secondary" onClick={()=>patchConversation({handoff_required:!(detail?.handoff_required??selectedItem.handoff_required)})}><Hand size={15}/>{(detail?.handoff_required??selectedItem.handoff_required)?'Quitar derivación':'Solicitar atención humana'}</button>
     </div>
     {(detail?.business_route_status||selectedItem.business_route_status)!=='conversation_context'&&(!detail?.business_id&&!selectedItem.business_id)&&<div className="whatsapp-route-warning"><AlertCircle size={16}/> Esta conversación necesita que identifiques el negocio antes de habilitar respuestas específicas.</div>}
     <div className="whatsapp-message-list">{messages.map(message=><div key={message.id} className={'whatsapp-message '+(message.direction==='outbound'?'outbound':'inbound')}><p>{message.body||'Mensaje de tipo '+message.message_type+' (contenido multimedia aún no disponible en la bandeja).'}</p><small>{new Date(message.created_at).toLocaleString('es-CO')} · {message.direction==='outbound'?(message.delivery_status||'enviado'):'recibido'}</small></div>)}{!messages.length&&<p className="empty">No hay mensajes cargados.</p>}</div>
     <form className="whatsapp-compose" onSubmit={sendMessage}><textarea value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Escribe una respuesta…" rows={2}/><button className="primary" disabled={sending||!draft.trim()}><Send size={17}/>{sending?'Enviando…':'Enviar'}</button></form>
     <small className="whatsapp-window-note">El envío manual de texto está sujeto a la ventana de atención de WhatsApp de 24 horas. Fuera de ella se requieren plantillas aprobadas.</small>
    </>}
   </div>
  </div>
 </section>;
}
