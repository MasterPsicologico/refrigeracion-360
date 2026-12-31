import test from 'node:test';import assert from 'node:assert/strict';import {validateRentalOrder,nextRentalStatus,canChangeRentalPricing} from '../server/api/_lib/rental-domain.js';
test('todas las rutas de creación fijan una modalidad de cobro compatible y el esquema conserva ese valor por defecto',async()=>{const {readFile}=await import('node:fs/promises');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');const schema=await readFile(new URL('../server/api/_lib/rental-schema.js',import.meta.url),'utf8');const privateInsert=api.slice(api.indexOf("insert into rental_orders(organization_id,rental_business_id,customer_id,order_source"),api.indexOf("return createdOrder;"));assert.match(privateInsert,/pricing_mode,duration_mode,fixed_hours/);assert.match(privateInsert,/\$\{order\.duration_mode==='open_ended'\?'open_ended':order\.duration_mode==='half_day'\?'half_day':order\.duration_mode==='full_day'\?'full_day':'fixed'\}/);assert.match(privateInsert,/\$\{order\.duration_mode==='open_ended'\?'open_ended':'fixed'\}/);const publicStart=api.indexOf("diagnosticStage='create_rental_order'");const publicInsert=api.slice(api.indexOf("insert into rental_orders(",publicStart),api.indexOf("if(machine){",publicStart));assert.match(publicInsert,/pricing_mode,duration_mode,fixed_hours/);assert.match(publicInsert,/\$\{pricingMode\},\$\{pricingMode==='open_ended'\?'open_ended':'fixed'\}/);assert.match(schema,/alter column pricing_mode set default 'fixed'/)});
test('la carga inicial expone el creador para conservar la autoasignación local del administrador',async()=>{const {readFile}=await import('node:fs/promises');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');assert.match(api,/business:\{id:business\.id,name:business\.name,created_by:business\.created_by/)});
test('la creación del alquiler no hace una consulta previa de disponibilidad y no muestra un estado engañoso',async()=>{const {readFile}=await import('node:fs/promises');const ui=await readFile(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');const start=ui.indexOf('const createOrder=async e=>');const end=ui.indexOf('const createMachine=',start);const handler=ui.slice(start,end);assert.doesNotMatch(handler,/assignment_preview/);assert.match(handler,/duration_mode:durationMode,pricing_mode:durationMode/);assert.match(handler,/hours:requestedHours/);assert.doesNotMatch(ui,/Verificando disponibilidad/)});
test('valida y normaliza una orden de alquiler',()=>{const v=validateRentalOrder({customer_name:' Ana Pérez ',phone:'3001234567',address:'Calle 10 # 4-20',hours:4,amount:12000,city:'Aguachica'});assert.equal(v.customer_name,'Ana Pérez');assert.equal(v.hours,4);assert.equal(v.amount,12000)});
test('rechaza dirección incompleta, horas inválidas y fecha incorrecta; calcula el precio en servidor',()=>{assert.throws(()=>validateRentalOrder({customer_name:'Ana',phone:'3001234567',address:'',hours:4}));assert.throws(()=>validateRentalOrder({customer_name:'Ana',phone:'3001234567',address:'Calle 1 # 2',hours:0}));assert.throws(()=>validateRentalOrder({customer_name:'Ana',phone:'3001234567',address:'Calle 1 # 2',hours:3}));assert.throws(()=>validateRentalOrder({customer_name:'Ana',phone:'3001234567',address:'Calle 1 # 2',hours:4,start_at:'fecha inválida'}));assert.equal(validateRentalOrder({address:'Calle 1 # 2',hours:5,amount:-1},{hourly_rate:3000,minimum_hours:4}).amount,15000)});
test('permite nombre y teléfono opcionales y mantiene el mínimo de cuatro horas',()=>{const order=validateRentalOrder({address:'Calle 1 # 2'});assert.equal(order.customer_name,'Cliente pendiente');assert.equal(order.phone,'');assert.equal(order.hours,4);assert.equal(order.amount,12000)});
test('el flujo nuevo acepta el pedido y permite salida inmediata, entrega, recogida e inspección',()=>{let s='received';for(const a of ['confirm','dispatch','arrive','deliver','dispatch_pickup','arrive_pickup','collect','inspect','release'])s=nextRentalStatus(s,a);assert.equal(s,'available');assert.throws(()=>nextRentalStatus('received','deliver'))});
test('el flujo antiguo de pedidos conserva compatibilidad',()=>{let s='received';for(const a of ['confirm','assign','prepare','dispatch','arrive','deliver','schedule_pickup','assign_pickup','dispatch_pickup','arrive_pickup','collect','inspect','release'])s=nextRentalStatus(s,a);assert.equal(s,'available')});
test('la API está autenticada y separa las organizaciones',async()=>{const {readFile}=await import('node:fs/promises');const src=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');assert.match(src,/requireUser/);assert.match(src,/organization_id=\$\{business\.organization_id\}/);assert.match(src,/rental_business_id=\$\{businessId\}/);assert.match(src,/rental_order_events/)});

test('las empresas de alquiler conservan LavaExpress y separan sus datos y miembros',async()=>{const {readFile}=await import('node:fs/promises');const schema=await readFile(new URL('../server/api/_lib/rental-schema.js',import.meta.url),'utf8');const access=await readFile(new URL('../server/api/_lib/rental-access.js',import.meta.url),'utf8');assert.match(schema,/'LavaExpress'/);assert.match(schema,/rental_business_members/);assert.match(schema,/rental_business_id/);assert.match(access,/rental_business_members/);assert.match(access,/membership_role==='admin'/)});
test('la vinculación usa código de seis dígitos y no concede administración por defecto',async()=>{const {readFile}=await import('node:fs/promises');const src=await readFile(new URL('../server/api/rentals/businesses.js',import.meta.url),'utf8');assert.match(src,/\^\\d\{6\}\$/);assert.match(src,/values\(\$\{business\.id\},\$\{business\.organization_id\},\$\{user\.id\},'worker'\)/);assert.match(src,/access\.role!==\'owner\'/)});

test('los trabajadores solo consultan y actualizan sus propias tareas de alquiler',async()=>{const {readFile}=await import('node:fs/promises');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');const ui=await readFile(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');assert.match(api,/r\.delivery_worker_id=\$\{user\.id\} or r\.pickup_worker_id=\$\{user\.id\}/);assert.match(api,/if\(!canManage\)/);assert.match(ui,/Mis tareas asignadas/);assert.match(ui,/RentalInventoryPanel/);const inventory=await readFile(new URL('../src/components/rentals/RentalInventoryPanel.jsx',import.meta.url),'utf8');assert.match(inventory,/if\(!canManage\)return null/);assert.match(inventory,/rental-inventory/)});

test('el inventario permite carga masiva con códigos secuenciales y límites',async()=>{const {readFile}=await import('node:fs/promises');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');assert.match(api,/action==='bulk_machines'/);assert.match(api,/count<1\|\|count>500/);assert.match(api,/LAV-/);assert.match(api,/for update/);});
test('inventario y tarifas utilizan la empresa autorizada',async()=>{const {readFile}=await import('node:fs/promises');const machines=await readFile(new URL('../server/api/rentals/machines.js',import.meta.url),'utf8');const settings=await readFile(new URL('../server/api/rentals/settings.js',import.meta.url),'utf8');assert.match(machines,/access\.business\.organization_id/);assert.match(settings,/access\.business\.organization_id/);assert.doesNotMatch(machines,/\$\{business\.organization_id\}/);assert.doesNotMatch(settings,/\$\{business\.organization_id\}/);});

test('acepta una fecha ISO válida y rechaza fechas con formato incorrecto',()=>{const base={customer_name:'Ana Pérez',phone:'3001234567',address:'Calle 10 # 4-20',hours:4,amount:12000};assert.equal(validateRentalOrder({...base,start_at:'2026-12-20T10:30:00.000Z'}).start_at,'2026-12-20T10:30:00.000Z');assert.throws(()=>validateRentalOrder({...base,start_at:'20/12/2026 10:30'}));});
test('la actualización de estados protege pedido, máquina e historial en una transacción',async()=>{const {readFile}=await import('node:fs/promises');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');assert.match(api,/select \* from rental_orders .* for update/);assert.match(api,/sql\.begin\(async tx/);assert.match(api,/rental_order_events/);assert.match(api,/status='rented'/);assert.match(api,/status='available'/);});

test('el cuaderno de clientes está aislado por empresa y conserva el historial previo',async()=>{const {readFile}=await import('node:fs/promises');const schema=await readFile(new URL('../server/api/_lib/rental-schema.js',import.meta.url),'utf8');const api=await readFile(new URL('../server/api/rentals/customers.js',import.meta.url),'utf8');assert.match(schema,/create table if not exists rental_customers/);assert.match(schema,/unique\(rental_business_id,phone\)/);assert.match(schema,/update rental_orders r set customer_id/);assert.match(api,/rental_business_id=\$\{business\.id\}/);assert.match(api,/access\.canManage/)});
test('los alquileres privados se enlazan al cliente del negocio y se marcan como privados',async()=>{const {readFile}=await import('node:fs/promises');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');assert.match(api,/insert into rental_customers/);assert.match(api,/customer_id,order_source/);assert.match(api,/'private'/)});

test('la API del cuaderno está registrada y el inventario conserva eventos de cada lavadora',async()=>{const {readFile}=await import('node:fs/promises');const router=await readFile(new URL('../api/index.js',import.meta.url),'utf8');const schema=await readFile(new URL('../server/api/_lib/rental-schema.js',import.meta.url),'utf8');const machines=await readFile(new URL('../server/api/rentals/machines.js',import.meta.url),'utf8');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');assert.match(router,/\/api\/rentals\/customers/);assert.match(schema,/create table if not exists rental_machine_events/);assert.match(machines,/insert into rental_machine_events/);assert.match(api,/rental_machine_events/)});

test('la inspección de devolución permite liberar o enviar la lavadora a mantenimiento',async()=>{const {readFile}=await import('node:fs/promises');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');const ui=await readFile(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');assert.match(api,/body\.machine_condition==='maintenance'/);assert.match(api,/last_maintenance_at/);assert.match(ui,/Presenta daño · En mantenimiento/)});

import {validateRentalOrder as validateRentalOrderWithMode} from '../server/api/_lib/rental-domain.js';
test('la modalidad fija inicia con el mínimo de cuatro horas y tarifa configurada',()=>{
 const order=validateRentalOrderWithMode({address:'Calle 10 # 4-20',hours:4,duration_mode:'fixed'},{hourly_rate:3000,minimum_hours:4});
 assert.equal(order.duration_mode,'fixed');assert.equal(order.hours,4);assert.equal(order.amount,12000);
});
test('la modalidad de tiempo libre queda persistida como modalidad independiente',()=>{
 const order=validateRentalOrderWithMode({address:'Calle 10 # 4-20',hours:4,duration_mode:'open_ended'},{hourly_rate:3000,minimum_hours:4});
 assert.equal(order.duration_mode,'open_ended');assert.equal(order.hours,4);assert.equal(order.amount,12000);
});
test('tiempo libre respeta mínimos y tarifas particulares de cada empresa',()=>{
 const order=validateRentalOrderWithMode({address:'Calle 10 # 4-20',hours:6,duration_mode:'open_ended'},{hourly_rate:3500,minimum_hours:6});
 assert.equal(order.hours,6);assert.equal(order.amount,21000);
});
test('rechaza una modalidad de alquiler desconocida',()=>{
 assert.throws(()=>validateRentalOrderWithMode({address:'Calle 10 # 4-20',hours:4,duration_mode:'flexible'},{hourly_rate:3000,minimum_hours:4}),/modalidad del alquiler no es válida/);
});
test('la recogida calcula en el servidor las horas reales y el importe del alquiler abierto',async()=>{
 const {readFile}=await import('node:fs/promises');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');
 assert.match(api,/locked\.duration_mode==='open_ended'/);assert.match(api,/ceil\(extract\(epoch from \(now\(\)-coalesce\(delivered_at,now\(\)\)\)\)\/3600\.0\)/);
 assert.match(api,/amount=case when/);assert.match(api,/billed_hours:order\.hours/);assert.match(api,/final_amount:order\.amount/);
});
test('la modalidad del alquiler tiene restricción de base de datos',async()=>{
 const {readFile}=await import('node:fs/promises');const schema=await readFile(new URL('../server/api/_lib/rental-schema.js',import.meta.url),'utf8');
 assert.match(schema,/add column if not exists duration_mode text not null default 'fixed'/);assert.match(schema,/check\(duration_mode in \('fixed','open_ended'\)\)/);
});

test('el administrador autorizado puede confirmar una recogida aunque no sea el trabajador asignado',async()=>{
 const {readFile}=await import('node:fs/promises');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');
 assert.match(api,/if\(!canManage&&\['dispatch_pickup','arrive_pickup','collect'\]\.includes\(action\)&&current\.pickup_worker_id!==user\.id\)/);
});

test('al guardar un alquiler el servidor asigna solo trabajadores libres y deja la recogida para su propia asignación',async()=>{
 const {readFile}=await import('node:fs/promises');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');
 assert.match(api,/not exists\(select 1 from rental_orders busy/);assert.match(api,/worker_assignment_status/);assert.match(api,/delivery_worker_id,pickup_worker_id,machine_id,status,worker_assignment_status/);assert.match(api,/auto_reserved/);assert.match(api,/worker_assignment_pending/);
});
test('aceptar una solicitud web crea un alquiler real y conserva la asignación pendiente si no hay trabajador libre',async()=>{
 const {readFile}=await import('node:fs/promises');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');
 assert.match(api,/converted_order_id/);assert.match(api,/source:'public_request'/);assert.match(api,/all_workers_busy_or_none_available/);assert.match(api,/dispatchPendingRentalAssignments/);assert.match(api,/source:'public_request'/);
});
test('el cliente solo recibe avisos de WhatsApp si autorizó expresamente y la estimación usa entregas históricas',async()=>{
 const {readFile}=await import('node:fs/promises');const schema=await readFile(new URL('../server/api/_lib/rental-schema.js',import.meta.url),'utf8');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');const form=await readFile(new URL('../src/components/RentalRequestForm.jsx',import.meta.url),'utf8');
 assert.match(form,/whatsapp_opt_in/);assert.match(api,/estimated_delivery_at/);assert.match(schema,/rental_customers c where c\.id=r\.customer_id and c\.whatsapp_opt_in=true/);
});
test('un trabajador puede iniciar directamente una recogida programada que ya tiene asignada',async()=>{const {nextRentalStatus}=await import('../server/api/_lib/rental-domain.js');assert.equal(nextRentalStatus('pickup_scheduled','dispatch_pickup'),'pickup_en_route')});
test('las tarjetas del trabajador muestran el nuevo resumen de entrega y recogida sin duplicar datos del cliente',async()=>{const {readFile}=await import('node:fs/promises');const ui=await readFile(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');const css=await readFile(new URL('../src/components/RentalOperations.css',import.meta.url),'utf8');assert.ok(ui.includes('rental-worker-task-summary-static'));assert.ok(ui.includes('rental-worker-rental-summary'));assert.ok(ui.includes('rental-worker-time-card delivery'));assert.ok(ui.includes('rental-worker-time-card pickup'));assert.ok(ui.includes("toLocaleTimeString('es-CO'"));assert.ok(ui.includes("toLocaleDateString('es-CO'"));assert.ok(ui.includes('Tiempo de alquiler'));assert.ok(ui.includes('Valor del servicio'));assert.doesNotMatch(ui,/setExpandedWorkerTaskId/);assert.doesNotMatch(ui,/expandedWorkerTaskId/);assert.ok(css.includes('.rental-worker-time-card.delivery'));assert.ok(css.includes('.rental-worker-time-card.pickup'));});
test('la recogida vencida permanece asignada al trabajador que hizo la entrega cuando no existe otro responsable',async()=>{const {readFile}=await import('node:fs/promises');const ui=await readFile(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');assert.match(ui,/order\.pickup_worker_id===user\.id\|\|\(!order\.pickup_worker_id&&order\.delivery_worker_id===user\.id\)/);assert.match(api,/pickup_worker_id is null and delivery_worker_id=\$\{user\.id\}/);assert.match(api,/pickup_self_assigned/);});
test('la tarjeta del administrador muestra una acción directa para iniciar una recogida vencida',async()=>{const {readFile}=await import('node:fs/promises');const ui=await readFile(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');assert.match(ui,/data\.canManage&&overdue/);assert.match(ui,/Ir a buscar lavadora/);assert.match(ui,/action:'claim_pickup'/);assert.match(ui,/setPickupConfirmOrder\(result\.order\)/);});
test('el trabajador recibe un pedido nuevo y puede aceptarlo antes de iniciar la entrega',async()=>{
 const {readFile}=await import('node:fs/promises');const ui=await readFile(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');
 assert.match(ui,/¡Tienes un nuevo pedido!/);assert.match(ui,/Entendido/);assert.match(api,/manager_acknowledged_worker_acceptance/);
});
test('el cuaderno digital se abre desde un acceso discreto dentro de alquileres',async()=>{
 const {readFile}=await import('node:fs/promises');const ui=await readFile(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');
 assert.match(ui,/rental-ledger-shortcut/);assert.match(ui,/setCustomerBookOpen\(true\)/);
});

test('la bandeja unificada aplica alcance por rol y conserva fecha de creación de alquileres',async()=>{const {readFile}=await import('node:fs/promises');const api=await readFile(new URL('../server/api/orders/index.js',import.meta.url),'utf8');const policy=await readFile(new URL('../server/api/_lib/orders-scope.js',import.meta.url),'utf8');assert.ok(api.includes('ordersScopeFor(me)'));assert.ok(api.includes("scope === 'platform_global'"));assert.ok(api.includes("scope === 'rental_businesses'"));assert.ok(api.includes("bm.role='admin'"));assert.ok(api.includes('r.delivery_worker_id=')&&api.includes('r.pickup_worker_id='));assert.ok(api.includes('bm.active=true'));assert.ok(api.includes("to_char(r.created_at at time zone 'America/Bogota','YYYY-MM-DD') as service_date"));assert.ok(!api.includes('to_char(coalesce(r.start_at,r.created_at)'));assert.ok(policy.includes("user?.role === 'owner'"));});

test('el trabajador asignado entiende la notificación sin aceptar la asignación',async()=>{
 const {readFile}=await import('node:fs/promises');
 const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');
 const ui=await readFile(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');
 assert.match(api,/acknowledge_assignment/);
 assert.match(api,/worker_assignment_acknowledged/);
 assert.match(api,/current\.delivery_worker_id!==user\.id/);
 assert.match(ui,/action:'acknowledge_assignment'/);
 assert.match(ui,/Entendido/);
});

test('un trabajador puede rechazar una asignación con motivo y el servidor la reasigna o la deja en cola',async()=>{const {readFile}=await import('node:fs/promises');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');const ui=await readFile(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');assert.match(api,/action==='reject_assignment'/);assert.match(api,/worker_rejected_assignment/);assert.match(api,/pending_queue/);assert.match(api,/worker_assignment_status='pending'/);assert.match(api,/persistent_queue/);assert.match(api,/dispatchPendingRentalAssignments/);assert.match(ui,/Rechazar pedido/);assert.match(ui,/Confirmar rechazo y reasignar/);});

test('la disponibilidad del propietario y del trabajador controla la asignación automática y permite tomar pedidos pendientes al activarse',async()=>{const {readFile}=await import('node:fs/promises');const schema=await readFile(new URL('../server/api/_lib/rental-schema.js',import.meta.url),'utf8');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');const businesses=await readFile(new URL('../server/api/rentals/businesses.js',import.meta.url),'utf8');const ui=await readFile(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');const publicRequests=await readFile(new URL('../src/components/RentalPublicRequests.jsx',import.meta.url),'utf8');assert.match(schema,/owner_delivery_enabled boolean not null default false/);assert.match(schema,/delivery_available boolean not null default true/);assert.match(api,/bm\.delivery_available=true/);assert.match(api,/owner_delivery_enabled=true/);assert.match(businesses,/set_delivery_availability/);assert.match(ui,/RentalPublicRequests/);assert.match(publicRequests,/role="switch"/);assert.match(publicRequests,/Disponibilidad encendida\. Desactivar/);assert.match(publicRequests,/Disponibilidad apagada\. Activar/);assert.match(publicRequests,/title=\{availability\.enabled\?'Encendido':'Apagado'\}/);});

test('una asignación notificada no vuelve a abrirse después de pulsar entendido',async()=>{
 const {hasWorkerAcceptedAssignment,isPendingWorkerAssignment}=await import('../src/lib/rental-assignment.js');
 const workerId='worker-123';
 const assigned={id:'order-1',delivery_worker_id:workerId,status:'washer_assigned',events:[{event_type:'assign_worker',details:{worker_id:workerId},created_at:'2026-12-23T10:00:00Z'}]};
 assert.equal(isPendingWorkerAssignment(assigned,workerId),true);
 const acknowledged={...assigned,events:[...assigned.events,{event_type:'worker_assignment_acknowledged',actor_id:workerId,details:{worker_id:workerId},created_at:'2026-12-23T10:01:00Z'}]};
 assert.equal(isPendingWorkerAssignment(acknowledged,workerId),false);
 assert.equal(isPendingWorkerAssignment(assigned,'another-worker'),false);
 const accepted={...assigned,events:[{event_type:'confirm',details:{source:'assigned_worker_confirmation',worker_id:workerId}}]};
 assert.equal(hasWorkerAcceptedAssignment(accepted,workerId),true);
});
test('el aviso al administrador solo aparece después de la aceptación real del trabajador',async()=>{
 const {readFile}=await import('node:fs/promises');
 const ui=await readFile(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');
 assert.match(ui,/hasWorkerAcceptedAssignment\(o,o\.delivery_worker_id\)/);
 assert.match(ui,/isPendingWorkerAssignment\(o,user\.id\)/);
});

test('la modalidad de cobro queda bloqueada después de registrar la recogida',()=>{for(const status of ['delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived'])assert.equal(canChangeRentalPricing({status,collected_at:null}),true);for(const status of ['collected','inspected','available','cancelled'])assert.equal(canChangeRentalPricing({status,collected_at:null}),false);assert.equal(canChangeRentalPricing({status:'pickup_scheduled',collected_at:'2026-12-22T18:00:00Z'}),false)});
test('la API vuelve a comprobar la recogida dentro de la transacción antes de guardar el precio',async()=>{const {readFile}=await import('node:fs/promises');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');const ui=await readFile(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');assert.match(api,/canChangeRentalPricing\(current\)/);assert.match(api,/canChangeRentalPricing\(locked\)/);assert.match(api,/collected_at is null and status in \('delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived'\)/);assert.match(ui,/order\.collected_at\|\|!\['delivered'/);assert.match(ui,/!order\.collected_at&&\['delivered'/);assert.match(ui,/!selected\.collected_at&&<div className="rental-worker-pricing"/)});

test('la creación conserva tiempo fijo, libre, medio tiempo y día completo con tarifas del servidor',()=>{const base={customer_name:'Ana',address:'Calle 1 # 2'};const fixed=validateRentalOrder({...base,duration_mode:'fixed',hours:4},{hourly_rate:3000,minimum_hours:4});assert.equal(fixed.duration_mode,'fixed');assert.equal(fixed.hours,4);assert.equal(fixed.amount,12000);const extra=validateRentalOrder({...base,duration_mode:'fixed',hours:7},{hourly_rate:3000,minimum_hours:4});assert.equal(extra.amount,21000);const free=validateRentalOrder({...base,duration_mode:'open_ended'},{hourly_rate:3000,minimum_hours:4});assert.equal(free.duration_mode,'open_ended');assert.equal(free.hours,4);assert.equal(free.amount,12000);const half=validateRentalOrder({...base,duration_mode:'half_day',hours:4},{hourly_rate:3000,minimum_hours:4});assert.equal(half.hours,18);assert.equal(half.amount,15000);const full=validateRentalOrder({...base,duration_mode:'full_day'},{hourly_rate:3000,minimum_hours:4});assert.equal(full.hours,24);assert.equal(full.amount,30000)});
test('los alquileres de tiempo libre no reciben hora de recogida automática al confirmar la entrega y las modalidades por día calculan su recogida',async()=>{const {readFile}=await import('node:fs/promises');const api=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');assert.match(api,/case when \$\{locked\.duration_mode\}='open_ended' then null when \$\{locked\.pricing_mode\}='half_day' then/);assert.match(api,/\$\{locked\.pricing_mode\}='full_day' then now\(\)\+interval '24 hours'/)});
test('el formulario permite elegir duración y las tarjetas muestran modalidad, horas y valor',async()=>{const {readFile}=await import('node:fs/promises');const ui=await readFile(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');assert.match(ui,/Duración del alquiler/);assert.match(ui,/Tiempo fijo/);assert.match(ui,/Tiempo libre/);assert.match(ui,/De un día para otro/);assert.match(ui,/Medio tiempo/);assert.match(ui,/Día completo/);assert.match(ui,/rental-create-hours/);assert.match(ui,/rental-worker-duration-chip/);assert.match(ui,/rental-order-duration/)});

test('la solicitud pública conserva modalidad, horas y cotización hasta crear el alquiler',async()=>{
 const {readFile}=await import('node:fs/promises');
 const form=await readFile(new URL('../src/components/RentalRequestForm.jsx',import.meta.url),'utf8');
 const publicApi=await readFile(new URL('../server/api/public/rental-request.js',import.meta.url),'utf8');
 const rentalApi=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');
 const schema=await readFile(new URL('../server/api/_lib/rental-schema.js',import.meta.url),'utf8');
 assert.match(form,/pricing_mode:form\.pricing_mode/);assert.match(form,/hours:form\.hours/);
 assert.match(publicApi,/add column if not exists/);assert.match(publicApi,/pricing_mode,requested_hours,quoted_amount/);
 assert.match(rentalApi,/request\.pricing_mode/);assert.match(rentalApi,/request\.requested_hours/);
 assert.match(schema,/add column if not exists pricing_mode text/);assert.match(schema,/add column if not exists quoted_amount numeric/);
});
test('el formulario público muestra una confirmación en lugar de limpiar y dejar visible el mismo formulario',async()=>{
 const {readFile}=await import('node:fs/promises');const form=await readFile(new URL('../src/components/RentalRequestForm.jsx',import.meta.url),'utf8');
 assert.match(form,/¡Listo! Ya recibimos tu solicitud/);assert.match(form,/Mantente pendiente de tu WhatsApp/);assert.match(form,/if\(submittedRequest\)return/);
});
