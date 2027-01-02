import {useMemo,useState} from 'react';
import {WashingMachine,ClipboardList,WalletCards,UserRound,ChevronRight,ChevronLeft,X,Users,RefreshCw} from 'lucide-react';
import {money,rentalWorkerCommission,rentalStatusLabels as labels} from '../../lib/rental-domain.js';

/**
 * Espacio de trabajo del trabajador: servicios, historial, recaudos y cuenta.
 * Las aperturas de expedientes se delegan al padre; no hay acceso a la API aquí.
 */
export default function RentalWorkerWorkspace({
 user={},data={},realtimeStatus='connecting',workerPanel='home',setWorkerPanel=()=>{},
 workerOpenTasks=[],workerPickupTasks=[],workerHistoryTasks=[],workerPaymentSummary={pending:0,paid:0,pendingCount:0,paidCount:0,earningsPending:0,earningsPaid:0,commissionPercent:30},
 workerOrders=[],onOpenOrder=()=>{},onRegisterPayment=()=>{},onRefresh=()=>{},hasMoreHistory=false,onLoadMoreHistory=()=>{},
}) {
 const [historyPage,setHistoryPage]=useState(1);
 const historyPageCount=Math.max(1,Math.ceil(workerHistoryTasks.length/10));
 const safeHistoryPage=Math.min(historyPage,historyPageCount);
 const visibleHistoryTasks=useMemo(()=>workerHistoryTasks.slice((safeHistoryPage-1)*10,safeHistoryPage*10),[workerHistoryTasks,safeHistoryPage]);
 if(data.canManage||workerPanel==='home')return null;
 return <>
  <nav className="rental-worker-bottom-nav" aria-label="Navegación del trabajador">
   <button type="button" className={workerPanel==='home'?'active':''} onClick={()=>setWorkerPanel('home')}><WashingMachine size={20}/><span>Inicio</span></button>
   <button type="button" className={workerPanel==='services'?'active':''} onClick={()=>setWorkerPanel('services')}><ClipboardList size={20}/><span>Servicios</span><i>{workerOpenTasks.length||''}</i></button>
   <button type="button" className={workerPanel==='payments'?'active':''} onClick={()=>setWorkerPanel('payments')}><WalletCards size={20}/><span>Recaudos</span><i>{workerPaymentSummary.pendingCount||''}</i></button>
   <button type="button" className={workerPanel==='account'?'active':''} onClick={()=>setWorkerPanel('account')}><UserRound size={20}/><span>Mi cuenta</span></button>
  </nav>
  <div className="rental-fullscreen rental-worker-panel-backdrop" role="dialog" aria-modal="true" aria-label="Panel del trabajador">
   <section className="rental-dashboard-panel rental-worker-panel">
    <header><div><span>REFRIGERACIÓN 360 · MI JORNADA</span><h2>{workerPanel==='services'?'Mis servicios':workerPanel==='payments'?'Mis recaudos':'Mi cuenta'}</h2><small>{workerPanel==='services'?'Entregas, alquileres activos y recogidas asignadas.':workerPanel==='payments'?'Seguimiento de los pagos asociados a tus servicios.':'Información de tu perfil y disponibilidad.'}</small></div><button type="button" onClick={()=>setWorkerPanel('home')} aria-label="Volver al inicio"><X/></button></header>
    {workerPanel==='services'&&<div className="rental-dashboard-panel-content rental-worker-services-panel">
     <div className="rental-worker-panel-metrics"><article><b>{workerOpenTasks.length}</b><span>Por atender</span></article><article><b>{workerHistoryTasks.length}</b><span>Finalizados</span></article></div>
     <div className="rental-worker-services-heading"><h3>Recogidas pendientes <span>({workerPickupTasks.length})</span></h3><button type="button" onClick={onRefresh} aria-label="Actualizar mis servicios"><RefreshCw size={15}/> Actualizar</button></div>
     <p className="rental-worker-panel-muted">Aquí aparecen únicamente las recogidas que todavía debes realizar. Al completarlas, desaparecerán automáticamente.</p>
     {workerPickupTasks.length?workerPickupTasks.map(({order})=><article className="rental-worker-service-row" key={order.id+'-pickup-pending'}><div><b>Recogida pendiente</b><small>{order.customer_name||'Cliente'} · {order.machine_code||'Lavadora pendiente'}</small><small>{[order.address,order.city].filter(Boolean).join(', ')}</small><span className="rental-worker-task-status">{labels[order.status]||order.status}</span></div><button type="button" onClick={()=>onOpenOrder(order)}>Abrir <ChevronRight size={15}/></button></article>):<div className="rental-worker-empty"><ClipboardList/><b>No tienes recogidas pendientes</b><p>Cuando te asignen una recogida aparecerá aquí. Las recogidas terminadas no se muestran en esta lista.</p></div>}
     <div className="rental-worker-services-heading"><h3>Servicios activos <span>({workerOpenTasks.filter(task=>task.kind!=='pickup').length})</span></h3></div>
     <p className="rental-worker-panel-muted">Pedidos de entrega o alquiler que siguen en curso. Puedes abrir su expediente para recuperar la operación aunque la tarjeta ya no esté en Inicio.</p>
     {workerOpenTasks.filter(task=>task.kind!=='pickup').length?workerOpenTasks.filter(task=>task.kind!=='pickup').map(({order,kind})=><article className="rental-worker-service-row" key={order.id+'-'+kind}><div><b>{kind==='delivery'?'Entrega / alquiler':'Servicio'}</b><small>{order.customer_name||'Cliente'} · {order.machine_code||'Lavadora pendiente'}</small><small>{[order.address,order.city].filter(Boolean).join(', ')}</small><span className="rental-worker-task-status">{labels[order.status]||order.status}</span></div><button type="button" onClick={()=>onOpenOrder(order)}>Abrir <ChevronRight size={15}/></button></article>):<div className="rental-worker-empty"><ClipboardList/><b>No tienes otros servicios activos</b><p>Los pedidos que sigan en curso aparecerán aquí.</p></div>}
     <div className="rental-worker-services-heading"><h3>Historial de servicios <span>({workerHistoryTasks.length})</span></h3></div>
     <p className="rental-worker-panel-muted">Esta sección conserva únicamente los servicios finalizados o cancelados.</p>
     {workerHistoryTasks.length?visibleHistoryTasks.map(({order,kind})=><article className="rental-worker-service-row completed" key={order.id+'-'+kind}><div><b>{kind==='pickup'?'Recogida':'Entrega'}</b><small>{order.customer_name||'Cliente'} · {order.machine_code||'Lavadora'}</small><small>{new Date(order.collected_at||order.delivered_at||order.created_at).toLocaleString('es-CO')}</small>
<small>{order.pickup_resolved_by_inventory?'Inventario confirma que la lavadora ya está disponible; recogida retirada de pendientes.':''}</small><span className="rental-worker-task-status">{labels[order.status]||order.status}</span></div><button type="button" onClick={()=>onOpenOrder(order)}>Expediente <ChevronRight size={15}/></button></article>):<p className="rental-worker-panel-muted">Los servicios finalizados aparecerán aquí.</p>}
     {hasMoreHistory&&<div className="rental-worker-load-more"><button type="button" onClick={onLoadMoreHistory}>Cargar historial anterior</button><small>Hay más registros anteriores disponibles en el servidor.</small></div>}
     {workerHistoryTasks.length>10&&<nav className="rental-history-pagination" aria-label="Paginación del historial"><button type="button" className="rental-pagination-button" disabled={safeHistoryPage<=1} onClick={()=>setHistoryPage(page=>Math.max(1,page-1))}><ChevronLeft size={17}/><span>Anterior</span></button><span className="rental-pagination-summary" aria-live="polite"><b>Página {safeHistoryPage} de {historyPageCount}</b><small>{workerHistoryTasks.length} servicios · mostrando {visibleHistoryTasks.length} de esta página</small></span><button type="button" className="rental-pagination-button primary" disabled={safeHistoryPage>=historyPageCount} onClick={()=>setHistoryPage(page=>Math.min(historyPageCount,page+1))}><span>Siguiente</span><ChevronRight size={17}/></button></nav>}
    </div>}
    {workerPanel==='payments'&&<div className="rental-dashboard-panel-content rental-worker-payments-panel">
     <div className="rental-worker-panel-metrics"><article><span>Comisión estimada de alquileres por cobrar</span><b>{money(workerPaymentSummary.earningsPending)}</b><small>{workerPaymentSummary.pendingCount} alquileres con cobro pendiente</small></article><article><span>Comisión calculada sobre cobros confirmados</span><b>{money(workerPaymentSummary.earningsPaid)}</b><small>{workerPaymentSummary.paidCount} alquileres cobrados · no equivale a comisión liquidada al trabajador</small></article></div>
     <p className="rental-worker-panel-muted">Estas cifras son comisiones estimadas según las asignaciones y el estado del cobro al cliente. El pago del cliente no significa que la comisión ya se haya liquidado al trabajador. Esta versión todavía no registra pagos de comisiones por separado; por eso no presenta estas cifras como dinero efectivamente pagado al trabajador.</p>
     {workerOrders.filter(order=>order.payment_status!=='paid'&&order.status!=='cancelled').map(order=><article className="rental-worker-service-row" key={order.id}><div><b>{order.customer_name||'Cliente'}</b><small>{order.machine_code||'Lavadora'} · Total {money(Number(order.amount||0)+Number(order.delivery_fee||0))}</small><small>Comisión estimada: {rentalWorkerCommission(order,user.id)} · {Number(order.worker_commission_percent??workerPaymentSummary.commissionPercent??30)}%</small><span className="rental-worker-task-status">Cobro del cliente pendiente</span></div><button type="button" onClick={()=>onRegisterPayment(order)}>Registrar pago <ChevronRight size={15}/></button></article>)}
     {workerOrders.filter(order=>order.payment_status==='paid').map(order=><article className="rental-worker-service-row completed" key={order.id}><div><b>{order.customer_name||'Cliente'}</b><small>{order.machine_code||'Lavadora'} · Total {money(Number(order.amount||0)+Number(order.delivery_fee||0))}</small><small>Comisión generada: {rentalWorkerCommission(order,user.id)}</small><span className="rental-worker-task-status">Cliente pagó {order.paid_at?'· '+new Date(order.paid_at).toLocaleDateString('es-CO'):''}</span></div><button type="button" onClick={()=>onOpenOrder(order)}>Ver expediente <ChevronRight size={15}/></button></article>)}
     {!workerOrders.length&&<div className="rental-worker-empty"><WalletCards/><b>Aún no hay recaudos</b><p>Los pagos de tus servicios aparecerán aquí.</p></div>}
    </div>}
    {workerPanel==='account'&&<div className="rental-dashboard-panel-content rental-worker-account-panel">
     <div className="rental-worker-profile"><span><UserRound size={30}/></span><div><b>{user?.full_name||user?.name||'Trabajador'}</b><small>{user?.username?'@'+user.username:'Cuenta de trabajador'}</small></div></div>
     <div className="rental-worker-account-row"><span>Empresa vinculada</span><b>{data.business?.name||'Sin empresa'}</b></div>
     <div className="rental-worker-account-row"><span>Estado de conexión</span><b>{realtimeStatus==='connected'?'Sincronización en tiempo real':'Conectando'}</b></div>
     <div className="rental-worker-account-row"><span>Servicios asignados</span><b>{workerOrders.length}</b></div>
     <div className="rental-worker-account-row"><span>Disponibilidad</span><b>{data.workers?.find(worker=>worker.id===user?.id)?.delivery_available===false?'No disponible':'Disponible'}</b></div>
     <p className="rental-worker-panel-muted">La disponibilidad se controla desde el interruptor de la pantalla principal. Las asignaciones y los estados se sincronizan con la empresa.</p>
    </div>}
   </section>
  </div>
 </>;
}
