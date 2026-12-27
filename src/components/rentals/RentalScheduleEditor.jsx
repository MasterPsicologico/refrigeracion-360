export default function RentalScheduleEditor({scheduleEditor,scheduleDraft,setScheduleDraft=()=>{},minHours=4,busy=false,error='',onClose=()=>{},onSubmit=()=>{}}) {
 if(!scheduleEditor)return null;
 return <div className="rental-fullscreen rental-worker-pickup-confirm-backdrop" role="dialog" aria-modal="true" aria-label="Editar horario del alquiler">
  <form className="rental-schedule-editor" onSubmit={onSubmit}>
   <header><div><span>HORARIO DEL ALQUILER</span><h2>Editar entrega y recogida</h2></div><button type="button" onClick={onClose} aria-label="Cerrar">×</button></header>
   <p>El cambio quedará guardado en el historial con el nombre de quien lo realizó.</p>
   {error&&<p className="rental-schedule-error" role="alert">{error}</p>}
   <label>{scheduleEditor.delivered_at?"Hora real de entrega":"Fecha y hora prevista de entrega"}<input required type="datetime-local" value={scheduleDraft.delivered_at} onChange={event=>setScheduleDraft(value=>({...value,delivered_at:event.target.value}))}/></label>
   <label>Duración solicitada<select value={scheduleDraft.duration_mode} onChange={event=>setScheduleDraft(value=>({...value,duration_mode:event.target.value}))}><option value="fixed">Por horas</option><option value="open_ended">Tiempo libre</option></select></label>
   {scheduleDraft.duration_mode==='fixed'&&<label>Cantidad de horas<input required type="number" min={minHours} max="720" step="1" value={scheduleDraft.hours} onChange={event=>setScheduleDraft(value=>({...value,hours:event.target.value}))}/><small>La recogida se recalculará automáticamente desde la hora de entrega.</small></label>}
   {scheduleDraft.duration_mode==='open_ended'&&<p className="rental-schedule-open-note">La recogida quedará sin hora fija. Al registrar la recogida, el sistema calculará las horas efectivas y el valor según la tarifa vigente.</p>}
   <div className="rental-schedule-preview"><span>Recogida calculada</span><b>{scheduleDraft.duration_mode==='open_ended'?'Por coordinar · tiempo libre':scheduleDraft.delivered_at&&Number(scheduleDraft.hours)>0?new Date(new Date(scheduleDraft.delivered_at).getTime()+Number(scheduleDraft.hours)*3600000).toLocaleString('es-CO'):'Completa la hora y duración'}</b></div>
   <footer><button type="button" className="rental-worker-pickup-cancel" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" className="rental-worker-pickup-accept" disabled={busy||!scheduleDraft.delivered_at||(scheduleDraft.duration_mode==='fixed'&&(!Number.isInteger(Number(scheduleDraft.hours))||Number(scheduleDraft.hours)<minHours||Number(scheduleDraft.hours)>720))}>{busy?'Guardando…':'Guardar cambios'}</button></footer>
  </form>
 </div>;
}
