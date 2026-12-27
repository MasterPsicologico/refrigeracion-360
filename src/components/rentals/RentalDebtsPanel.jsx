import {Wallet,Users,Phone,MapPin,CalendarDays,ChevronRight,CheckCircle2,RefreshCw} from 'lucide-react';
import {money} from '../../lib/rental-domain.js';

/**
 * Cartera de la empresa activa.
 * Solo presenta órdenes que el controlador ya filtró por business_id y permisos.
 * La confirmación del pago se delega al expediente principal.
 */
export default function RentalDebtsPanel({
  canManage=false,
  totals={pending:0,pendingCount:0},
  pendingOrders=[],
  businessName='Refrigeración 360',
  busy=false,
  onRefresh=()=>{},
  onReviewPayment=()=>{},
}) {
  if(!canManage)return null;
  return <div className="rental-dashboard-panel-content">
    <section className="rental-debts-panel">
      <div className="rental-debts-summary">
        <div><span>TOTAL PENDIENTE</span><strong>{money(totals.pending||0)}</strong><small>{totals.pendingCount||0} {(totals.pendingCount||0)===1?'alquiler pendiente':'alquileres pendientes'}</small></div>
        <span className="rental-debts-summary-icon"><Wallet size={30}/></span>
      </div>
      <div className="rental-debts-heading">
        <div><h3>Clientes con saldo pendiente</h3><p>Solo se contabilizan órdenes no canceladas que aún no tienen un pago confirmado.</p></div>
        <button type="button" className="rental-secondary" onClick={onRefresh} disabled={busy}><RefreshCw size={15}/> Actualizar</button>
      </div>
      {pendingOrders.length?pendingOrders.map(order=>{
        const phone=String(order.phone||'').replace(/[^0-9]/g,'');
        const wa=phone?(phone.startsWith('57')?phone:phone.length===10?'57'+phone:phone):'';
        const amount=Number(order.amount||0)+Number(order.delivery_fee||0);
        const message='Hola '+(order.customer_name||'').trim()+', te saludamos de '+(businessName||'Refrigeración 360')+'. Te recordamos amablemente que tienes un saldo pendiente de '+money(amount)+' por el servicio de alquiler de lavadora. Cuando realices el pago por favor envíanos el comprobante para confirmarlo. ¡Muchas gracias!';
        return <article className="rental-debt-card" key={order.id}>
          <div className="rental-debt-card-main">
            <span className="rental-debt-avatar"><Users size={22}/></span>
            <div><b>{order.customer_name||'Cliente sin nombre'}</b><small><Phone size={13}/>{order.phone||'Sin teléfono registrado'}</small><small><MapPin size={13}/>{[order.address,order.city].filter(Boolean).join(', ')||'Sin dirección registrada'}</small><small><CalendarDays size={13}/>Servicio: {new Date(order.created_at).toLocaleDateString('es-CO')}</small></div>
            <strong>{money(amount)}</strong>
          </div>
          <div className="rental-debt-actions">
            {wa&&<a href={'https://wa.me/'+wa+'?text='+encodeURIComponent(message)} target="_blank" rel="noreferrer">Recordar por WhatsApp <ChevronRight size={15}/></a>}
            <button type="button" className="rental-primary" onClick={()=>onReviewPayment(order)}>Revisar y confirmar pago</button>
          </div>
        </article>;
      }):<div className="rental-empty"><CheckCircle2/><b>No hay cuentas pendientes</b><span>Los alquileres pendientes de pago aparecerán aquí hasta que se confirme el recaudo.</span></div>}
    </section>
  </div>;
}
