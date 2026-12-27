import {Users} from 'lucide-react';

/**
 * Miembros y permisos de la empresa seleccionada.
 * Los cambios se delegan al controlador, que aplica autorización y alcance
 * por business_id en el servidor.
 */
export default function RentalBusinessTeamPanel({
 canManage=false,members=[],business=null,busy=false,
 onRoleChange=()=>{},onAvailabilityChange=()=>{},onRemove=()=>{},
}) {
 if(!canManage||!members.length)return null;
 return <section className="rental-members">
  <h3>Equipo vinculado a {business?.name||'esta empresa'}</h3>
  <p className="rental-members-help">La disponibilidad controla nuevas entregas. Las recogidas programadas o vencidas sin iniciar no bloquean al trabajador; una ruta iniciada sí.</p>
  {members.map(member=><article key={member.user_id}>
   <div><b>{member.full_name}</b><small>@{member.username} · Cuenta: {member.account_role}</small></div>
   {business?.membership_role==='owner'
    ?<select aria-label={'Rol de '+member.full_name} value={member.business_role} onChange={event=>onRoleChange(member,event.target.value)} disabled={busy}><option value="worker">Trabajador</option><option value="admin">Administrador de esta empresa</option></select>
    :<span>{member.business_role==='admin'?'Administrador':'Trabajador'}</span>}
   {member.business_role==='worker'&&<button type="button" className={'rental-member-availability '+(member.delivery_available?'is-on':'is-off')} onClick={()=>onAvailabilityChange(member,!member.delivery_available)} disabled={busy}>{member.delivery_available?'Disponible':'Pausado'}</button>}
   {(business?.membership_role==='owner'||member.business_role!=='admin')&&<button type="button" onClick={()=>onRemove(member)} disabled={busy||member.account_role==='owner'}>Retirar</button>}
  </article>)}
 </section>;
}
