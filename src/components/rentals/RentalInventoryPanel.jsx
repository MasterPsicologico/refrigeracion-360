import {WashingMachine,PackageCheck,Clock3,Settings,MapPin,CalendarClock,Pencil,Trash2} from 'lucide-react';

/**
 * Panel de inventario de alquileres.
 * No consulta ni modifica datos por su cuenta: recibe el inventario de la
 * empresa activa y delega cada mutación al controlador de RentalOperations.
 */
export default function RentalInventoryPanel({
  canManage,
  machines=[],
  filteredMachines=[],
  inventoryTotals={available:0,rented:0,maintenance:0},
  busy=false,
  onUpdateMachine=()=>{},
  onEditMachine=()=>{},
  onArchiveMachine=()=>{},
}) {
  if(!canManage)return null;

  return <div className="rental-dashboard-panel-content">
    <section className="rental-inventory" data-premium="true">
      <div className="rental-inventory-heading">
        <div className="rental-inventory-heading-icon"><PackageCheck size={27}/></div>
        <div className="rental-inventory-heading-copy">
          <h3>Inventario</h3>
          <p>Controla disponibilidad, ubicación, mantenimiento e historial.</p>
        </div>
        <div className="rental-inventory-total"><b>{machines.length}</b><span>equipos</span></div>
      </div>
      <div className="rental-inventory-summary">
        <div className="rental-inventory-metric available"><WashingMachine/><b>{inventoryTotals.available}</b><span>Disponibles</span></div>
        <div className="rental-inventory-metric rented"><Clock3/><b>{inventoryTotals.rented}</b><span>En alquiler</span></div>
        <div className="rental-inventory-metric maintenance"><Settings/><b>{inventoryTotals.maintenance}</b><span>Mantenimiento</span></div>
      </div>
      {machines.length ? filteredMachines.length ? filteredMachines.map(machine=>
        <article className={'rental-machine-card rental-machine-card-premium '+machine.status} key={machine.id}>
          <div className="rental-machine-photo"><img src="/lavadora-semiautomatica.webp" alt="Lavadora semiautomática" loading="lazy"/></div>
          <div className="rental-machine-main">
            <b>{machine.asset_code}</b>
            <small className="rental-machine-model">{[machine.brand,machine.model].filter(Boolean).join(' ')||'Modelo sin registrar'}</small>
            <span className={'rental-machine-status '+machine.status}><i/>{machine.status==='available'?'Disponible':machine.status==='maintenance'?'Mantenimiento':machine.status==='rented'?'Alquilada':machine.status==='assigned'?'Asignada':'Inactiva'}</span>
            {machine.location&&<small className="rental-machine-location"><MapPin size={12}/>{machine.location}</small>}
            {machine.next_maintenance_at&&<small className="rental-maintenance-date"><CalendarClock size={12}/> Próximo mantenimiento: {new Date(machine.next_maintenance_at+'T12:00:00').toLocaleDateString('es-CO')}</small>}
          </div>
          <div className="rental-machine-controls">
            <small className="rental-machine-hours"><Clock3 size={17}/>{machine.cumulative_rental_hours||0} h</small>
            <select aria-label={'Estado de '+machine.asset_code} disabled={busy||['rented','assigned'].includes(machine.status)} value={machine.status} onChange={event=>onUpdateMachine(machine,event.target.value)}>
              <option value="available">Disponible</option><option value="assigned">Asignada</option><option value="rented">Alquilada</option><option value="maintenance">Mantenimiento</option><option value="inactive">Inactiva</option>
            </select>
          </div>
          <div className="rental-machine-actions">
            <button type="button" title="Editar equipo" aria-label={'Editar '+machine.asset_code} disabled={busy||['rented','assigned'].includes(machine.status)} onClick={()=>onEditMachine(machine)}><Pencil size={18}/></button>
            <button type="button" className="danger" title="Retirar equipo del inventario" aria-label={'Eliminar '+machine.asset_code} disabled={busy||['rented','assigned'].includes(machine.status)} onClick={()=>onArchiveMachine(machine)}><Trash2 size={18}/></button>
          </div>
          <details className="rental-machine-history">
            <summary>Historial ({machine.history?.length||0})</summary>
            {(machine.history||[]).map((event,index)=><small key={event.id||index}>{new Date(event.created_at).toLocaleString('es-CO')} · {event.event_type} · {event.from_status||'—'} → {event.to_status||'—'}</small>)}
          </details>
        </article>
      ) : <div className="rental-empty compact">No hay equipos que coincidan con tu búsqueda.</div> : <div className="rental-empty compact">Agrega las lavadoras que tienes disponibles.</div>}
    </section>
  </div>;
}
