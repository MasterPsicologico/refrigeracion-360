import {useState} from 'react';
import {ClipboardList,Wrench,Check,Star,Activity,Snowflake,Bell,Camera,ShieldCheck,UserRound,Pencil,LockKeyhole,CalendarDays,ArrowUpRight,Heart} from 'lucide-react';
import {api,imageToDataUrl,dateOnly,money,formatDateOnly} from '../../lib/app-runtime.js';

export default function MyProfile({user,orders,alertsEnabled,onEnableAlerts,onLogout,onUserUpdate,onNavigate}){
 const [editing,setEditing]=useState(false),[saving,setSaving]=useState(false),[photoBusy,setPhotoBusy]=useState(false),[name,setName]=useState(user.full_name||''),[birth,setBirth]=useState(dateOnly(user.date_of_birth)),[localError,setLocalError]=useState('');
 const admin=['owner','admin'].includes(user.role),technician=user.role==='technician';
 const completed=orders.filter(o=>['Terminado','Pagado'].includes(o.status));
 const active=orders.filter(o=>!['Terminado','Pagado','Cancelado'].includes(o.status));
 const cancelled=orders.filter(o=>o.status==='Cancelado');
 const revenue=completed.reduce((sum,o)=>sum+Number(o.quoted_amount||0),0);
 const stats=admin?[
  {label:'Órdenes gestionadas',value:orders.length,icon:ClipboardList,tone:'cyan'},
  {label:'Servicios activos',value:active.length,icon:Wrench,tone:'gold'},
  {label:'Servicios terminados',value:completed.length,icon:Check,tone:'green'},
  {label:'Ingresos cerrados',value:money(revenue),icon:Star,tone:'purple'}
 ]:technician?[
  {label:'Servicios asignados',value:orders.length,icon:ClipboardList,tone:'cyan'},
  {label:'Servicios activos',value:active.length,icon:Wrench,tone:'gold'},
  {label:'Servicios terminados',value:completed.length,icon:Check,tone:'green'},
  {label:'Servicios cancelados',value:cancelled.length,icon:Activity,tone:'purple'}
 ]:[
  {label:'Pedidos vinculados',value:0,icon:ClipboardList,tone:'cyan'},
  {label:'Servicios activos',value:0,icon:Wrench,tone:'gold'},
  {label:'Servicios completados',value:0,icon:Check,tone:'green'},
  {label:'Actividad registrada',value:0,icon:Activity,tone:'purple'}
 ];
 const roleLabel={owner:'Propietario',admin:'Administrador',technician:'Técnico',customer:'Cliente'}[user.role]||'Usuario';
 async function uploadOwnPhoto(file){if(!file)return;if(!navigator.onLine){setLocalError('No hay conexión a Internet. Conéctate e intenta subir la fotografía nuevamente.');return}if(file.size>12*1024*1024){setLocalError('La imagen original no puede superar 12 MB.');return}setPhotoBusy(true);setLocalError('');try{const data_url=await imageToDataUrl(file);await api('/users/avatar',{method:'POST',body:JSON.stringify({data_url})});const fresh=await api('/auth/me');onUserUpdate(fresh.user);setLocalError('Fotografía actualizada correctamente. Si no aparece de inmediato, vuelve a abrir Perfil.')}catch(err){setLocalError(err.message)}finally{setPhotoBusy(false)}}
 async function save(e){e.preventDefault();setSaving(true);setLocalError('');try{const data=await api('/auth/me',{method:'PATCH',body:JSON.stringify({full_name:name,date_of_birth:birth})});onUserUpdate(data.user);setEditing(false)}catch(err){setLocalError(err.message)}finally{setSaving(false)}}
 const joined=user.created_at?new Date(user.created_at).toLocaleDateString('es-CO',{day:'2-digit',month:'long',year:'numeric'}):'No disponible';
 return <div className="profile-screen">
  <section className="profile-hero">
   <div className="profile-hero-art" aria-hidden="true"><span className="profile-snowflake">❄</span><span className="profile-ac-unit"><i/></span></div>
   <div className="profile-hero-top"><div className="profile-brand-mark"><Snowflake/><span><b>Refrigeración 360°</b><small>Tu talento, nuestro motor</small></span></div><div className="profile-hero-actions"><span className="profile-live"><i/> Cuenta activa</span><button type="button" className="profile-icon-button" onClick={onEnableAlerts} aria-label="Configurar notificaciones"><Bell/></button></div></div>
   <div className="profile-identity"><label className="profile-avatar-upload"><div className="profile-avatar">{user.profile_image_updated_at?<img src={'/api/users/avatar?v='+encodeURIComponent(user.profile_image_updated_at)} alt="Fotografía de perfil"/>:(user.full_name||'U').trim().charAt(0).toUpperCase()}</div><span><Camera size={14}/>{photoBusy?'Subiendo…':'Cambiar foto'}</span><input type="file" accept="image/jpeg,image/png,image/webp" disabled={photoBusy} onChange={e=>{const file=e.target.files?.[0];uploadOwnPhoto(file);e.target.value=''}}/></label><div className="profile-identity-copy"><span className="profile-eyebrow">CUENTA PERSONAL</span><h2>{user.full_name}</h2><p>{roleLabel} · @{user.username}</p><span className="profile-verified"><ShieldCheck size={15}/> Perfil de usuario</span></div></div>
   <div className="profile-completion"><div><b>Estado de tu cuenta</b><small>Sesión autenticada y acceso habilitado</small></div><span className="profile-completion-track"><i style={{width:'100%'}}/></span><strong>Activa</strong></div>
  </section>
  <section className="profile-stat-grid">{stats.map(({label,value,icon:Icon,tone})=><article className={'profile-stat '+tone} key={label}><span><Icon size={23}/></span><div><strong>{value}</strong><small>{label}</small></div></article>)}</section>
  <section className="profile-info-panel">
   <div className="profile-section-heading"><span><UserRound/></span><div><h3>Información personal</h3><p>Los datos de tu cuenta en Refrigeración 360°</p></div><button type="button" className="profile-edit-button" onClick={()=>{setName(user.full_name||'');setBirth(dateOnly(user.date_of_birth));setEditing(v=>!v)}}><Pencil size={15}/>{editing?'Cancelar':'Editar perfil'}</button></div>
   {editing?<form className="profile-edit-grid" onSubmit={save}><label>Nombre completo<input required maxLength="120" value={name} onChange={e=>setName(e.target.value)}/></label><label>Fecha de nacimiento<input type="date" value={birth||''} onChange={e=>setBirth(e.target.value)}/></label><div className="profile-readonly"><span>Usuario</span><b>@{user.username}</b></div><div className="profile-readonly"><span>Tipo de cuenta</span><b>{roleLabel}</b></div>{localError&&<p className="profile-error">{localError}</p>}<button className="profile-action primary" disabled={saving}>{saving?'Guardando…':'Guardar cambios'}</button></form>:<div className="profile-details-grid"><div><UserRound/><span>Nombre completo</span><b>{user.full_name}</b></div><div><LockKeyhole/><span>Nombre de usuario</span><b>@{user.username}</b></div><div><ShieldCheck/><span>Tipo de cuenta</span><b>{roleLabel}</b></div><div><CalendarDays/><span>Fecha de registro</span><b>{joined}</b></div><div><CalendarDays/><span>Fecha de nacimiento</span><b>{user.date_of_birth?formatDateOnly(user.date_of_birth):'No registrada'}</b></div><div><Activity/><span>Estado</span><b className="profile-status-text">Cuenta activa</b></div></div>}
  </section>
  <section className="profile-info-panel">
   <div className="profile-section-heading"><span><Activity/></span><div><h3>Mi actividad</h3><p>Accesos directos a las herramientas de tu cuenta</p></div></div>
   <div className="profile-links">
    <button onClick={()=>onNavigate('orders')}><ClipboardList/><span><b>Mis pedidos y servicios</b><small>Consulta órdenes y estados disponibles para tu cuenta</small></span><ArrowUpRight/></button>
    {admin&&<button onClick={()=>onNavigate('team')}><UserRound/><span><b>Equipo de trabajo</b><small>Gestiona usuarios y personal de la empresa</small></span><ArrowUpRight/></button>}
    {admin&&<button onClick={()=>onNavigate('allies')}><Heart/><span><b>Red de aliados</b><small>Consulta técnicos y perfiles profesionales</small></span><ArrowUpRight/></button>}
    {admin&&<button onClick={()=>onNavigate('help')}><Activity/><span><b>Centro de aprendizaje</b><small>Guías y recursos de la plataforma</small></span><ArrowUpRight/></button>}
   </div>
   {!admin&&!technician&&<p className="profile-data-note">Los pedidos públicos todavía no están vinculados a esta cuenta de usuario; por eso no se muestran cifras estimadas ni estadísticas inventadas.</p>}
  </section>
  <section className="profile-security-panel"><div className="profile-security-title"><LockKeyhole/><div><h3>Preferencias y seguridad</h3><p>Controla los avisos y el acceso a tu cuenta</p></div></div><div className="profile-security-actions"><div><Bell/><span><b>Notificaciones</b><small>{alertsEnabled?'Avisos activados en este dispositivo':'Activa avisos de nuevos movimientos'}</small></span><button onClick={onEnableAlerts}>{alertsEnabled?'Activadas':'Activar'}</button></div><div><LockKeyhole/><span><b>Sesión y privacidad</b><small>La sesión está protegida mediante acceso autenticado</small></span><button onClick={onLogout}>Cerrar sesión</button></div></div></section>
  <div className="profile-footer-note">Refrigeración 360° · Perfil personal · Datos sincronizados</div>
 </div>
}
