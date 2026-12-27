import {X} from 'lucide-react';

export default function RentalIncidentDialog({
 incidentOrder,incidentType='customer_unavailable',setIncidentType=()=>{},
 incidentDescription='',setIncidentDescription=()=>{},busy=false,error='',
 onClose=()=>{},onSubmit=()=>{},
}) {
 if(!incidentOrder)return null;
 return <div className="rental-fullscreen rental-worker-incident-backdrop" role="dialog" aria-modal="true" aria-label="Reportar incidencia">
  <form className="rental-form rental-worker-incident-form" onSubmit={onSubmit}>
   <header><div><span>SERVICIO · R360-{incidentOrder.id.slice(0,8).toUpperCase()}</span><h2>Reportar incidencia</h2></div><button type="button" onClick={onClose} aria-label="Cerrar"><X/></button></header>
   <p>La incidencia quedará registrada en el historial del alquiler y será visible para administración.</p>
   <label>Tipo de incidencia<select value={incidentType} onChange={event=>setIncidentType(event.target.value)}><option value="customer_unavailable">Cliente no disponible</option><option value="wrong_address">Dirección incorrecta</option><option value="delivery_issue">Problema con la entrega</option><option value="pickup_issue">Problema con la recogida</option><option value="machine_damage">Daño o falla de la lavadora</option><option value="schedule_change">Solicitud de cambio de horario</option><option value="other">Otra incidencia</option></select></label>
   <label>Describe lo ocurrido<textarea required minLength={5} maxLength={1200} value={incidentDescription} onChange={event=>setIncidentDescription(event.target.value)} placeholder="Explica brevemente qué sucedió y si requiere atención de administración."/></label>
   {error&&<p className="rental-incoming-error" role="alert">{error}</p>}
   <button className="rental-primary" disabled={busy||incidentDescription.trim().length<5}>{busy?'Enviando…':'Enviar incidencia'}</button>
  </form>
 </div>;
}
