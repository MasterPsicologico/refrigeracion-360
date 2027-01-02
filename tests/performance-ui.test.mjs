import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read=path=>readFile(new URL(path,import.meta.url),'utf8');

test('las actualizaciones silenciosas no bloquean la interfaz ni recargan directorios',async()=>{
 const source=await read('../src/components/RentalOperations.jsx');
 assert.match(source,/refresh=async\(nextId=businessId,\{silent=false\}=\{\}\)/);
 assert.match(source,/if\(!silent\)setBusy\(true\)/);
 assert.match(source,/managementLoadedBusiness\.current!==chosen\.id/);
 assert.match(source,/setInterval\(tick,realtimeStatus==='connected'\?45000:10000\)/);
});

test('los eventos SSE se agrupan y no provocan una recarga completa por cada evento',async()=>{
 const source=await read('../src/components/RentalOperations.jsx');
 assert.match(source,/realtimeRefreshTimer\.current=window\.setTimeout/);
 assert.match(source,/refreshRef\.current\?\.\(lastBusiness\.current\|\|businessId,\{silent:true\}\)/);
 assert.match(source,/if\(realtimeRefreshTimer\.current\)window\.clearTimeout/);
});

test('las acciones del trabajador actualizan el estado local antes de esperar a la API',async()=>{
 const source=await read('../src/components/RentalOperations.jsx');
 const action=source.slice(source.indexOf('const advanceWorkerTask='),source.indexOf('const setPricingMode='));
 assert.ok(action.indexOf('applyOrder(optimistic)')<action.indexOf('await api('));
 assert.match(action,/applyOrder\(previous\)/);
 assert.match(action,/refresh\(businessId,\{silent:true\}\)/);
});

test('la navegación conserva la posición de desplazamiento por sección',async()=>{
 const app=await read('../src/App.jsx');
 assert.match(app,/tabScrollPositions=useRef\(new Map\(\)\)/);
 assert.match(app,/tabScrollPositions\.current\.set\(tab,window\.scrollY\|\|0\)/);
 assert.match(app,/window\.scrollTo\(\{top:saved,behavior:'instant'\}\)/);
});

test('el módulo de alquileres conserva el estado y pausa su sincronización cuando está oculto',async()=>{
 const app=await read('../src/App.jsx');
 assert.match(app,/keepTab\('orders',\['owner','admin'\]\.includes\(user\.role\)&&<ModuleBoundary><RentalOperations user=\{user\} isVisible=\{tab==='orders'\} openNewOrderRequest=/);
 assert.match(app,/const keepTab=\(id,content\)=>\(visitedTabs\.has\(id\)\|\|tab===id\)\?/);
 assert.match(app,/persistent-tab-panel\" hidden=\{tab!==id\}/);
 assert.match(app,/setVisitedTabs\(current=>current\.has\(tab\)\?current:new Set\(\[\.\.\.current,tab\]\)\)/);
 const rental=await read('../src/components/RentalOperations.jsx');
 assert.match(app,/RentalOperations user=\{user\} isVisible=\{tab==='orders'\}/);
 assert.match(rental,/if\(!businessId\|\|!isVisible\)return/);
 assert.match(rental,/if\(isVisible&&dataLoaded&&businessId\)refreshRef\.current/);
});

test('el botón Iniciar recogida abre el expediente en vez de enviar una salida sin ETA',async()=>{
 const source=await read('../src/components/RentalOperations.jsx');
 const card=source.slice(source.indexOf('const nextAction='),source.indexOf('</article></React.Fragment>',source.indexOf('const nextAction=')));
 assert.match(card,/if\(action==='dispatch_pickup'\)\{setSelected\(order\);return\}/);
 assert.doesNotMatch(card,/busy\?'Actualizando/);
});

test('al abrir órdenes de alquiler selecciona hoy y al navegar centra la fecha seleccionada',async()=>{
 const source=await read('../src/components/RentalOperations.jsx');
 assert.match(source,/activePanel==='orders'&&data\.canManage\)\{setCalendarDate\(localDateKey\(new Date\(\)\)\);setOrdersPage\(1\)\}/);
 assert.match(source,/activePanel!=='orders'\|\|!data\.canManage/);
 assert.match(source,/const centerSelectedDay=\(\)=>/);
 assert.match(source,/button\.getAttribute\('aria-pressed'\)==='true'/);
 assert.match(source,/\[0,120,320(?:,\d+)+\]\.forEach/);
 assert.match(source,/behavior:'auto'/);
 assert.match(source,/strip\.scrollLeft=target/);
});

test('la aceptación atendida se bloquea localmente antes de sincronizar y no vuelve a abrirse por respuestas atrasadas',async()=>{
 const source=await read('../src/components/RentalOperations.jsx');
 const refresh=source.slice(source.indexOf('const refresh=async'),source.indexOf('const respondToIncomingAssignment='));
 const acknowledge=source.slice(source.indexOf('{acceptedNotice&&'),source.indexOf('{activePickupReminder&&'));
 assert.match(refresh,/localStorage\.getItem\(key\)/);
 assert.match(refresh,/dismissedAcceptedNotices\.current\.add\(o\.id\)/);
 assert.ok(acknowledge.indexOf('dismissedAcceptedNotices.current.add(noticeId)')<acknowledge.indexOf('await api('));
 assert.match(acknowledge,/setAcceptedNotice\(null\)/);
 assert.doesNotMatch(acknowledge,/await refresh\(businessId\)/);
});

test('el endpoint de confirmación del administrador es idempotente y no duplica eventos',async()=>{
 const source=await read('../server/api/rentals/index.js');
 const action=source.slice(source.indexOf("if(action==='acknowledge_worker_acceptance')"),source.indexOf("if(action==='acknowledge_pickup_reminder')"));
 assert.match(action,/manager_acknowledged_at is null returning \*/);
 assert.match(action,/if\(updated\)\{/);
 assert.match(action,/alreadyAcknowledged:true/);
 assert.equal((action.match(/manager_acknowledged_worker_acceptance/g)||[]).length,1);
});

test('una asignación rechazada no se interpreta como aceptación del trabajador actual',async()=>{
 const helper=await read('../src/lib/rental-assignment.js');
 assert.match(helper,/worker_rejected_assignment/);
 assert.match(helper,/decisions\.reduce/);
 assert.match(helper,/latest\?\.event_type==='confirm'/);
});

test('el servidor valida la aceptación por el evento del trabajador actual y descarta avisos obsoletos',async()=>{
 const source=await read('../server/api/rentals/index.js');
 const action=source.slice(source.indexOf("if(action==='acknowledge_worker_acceptance')"),source.indexOf("if(action==='acknowledge_pickup_reminder')"));
 assert.match(action,/actor_id=\$\{locked\.delivery_worker_id\}/);
 assert.match(action,/worker_rejected_assignment/);
 assert.match(action,/staleNotice:true/);
 assert.doesNotMatch(action,/current\.status!=='confirmed'/);
});

test('el administrador descarta una notificación obsoleta sin mostrar error de aceptación',async()=>{
 const source=await read('../src/components/RentalOperations.jsx');
 assert.match(source,/result\.staleNotice/);
 assert.match(source,/asignación rechazada o reemplazada/);
 assert.doesNotMatch(source,/El trabajador todavía no ha aceptado este pedido/);
});

test('el calendario de administración abre hoy, permite conservar otra fecha y centra el día seleccionado',async()=>{
 const source=await read('../src/components/RentalOperations.jsx');
 assert.match(source,/activePanel==='orders'&&data\.canManage\)\{setCalendarDate\(localDateKey\(new Date\(\)\)\);setOrdersPage\(1\)\}/);
 assert.match(source,/setCalendarDate\(localDateKey\(new Date\(\)\)\)/);
 assert.match(source,/const centerSelectedDay=\(\)=>/);
 assert.match(source,/button\.getAttribute\('aria-pressed'\)==='true'/);
 assert.match(source,/\[0,120,320(?:,\d+)+\]\.forEach/);
 assert.match(source,/strip\.clientWidth-dayRect\.width\)\/2/);
 assert.doesNotMatch(source,/if\(calendarDate!==today\)\{setCalendarDate\(today\);return\}/);
});


test('Órdenes de servicio conserva filtros y fecha al cambiar de sección',async()=>{
 const source=await read('../src/App.jsx');
 assert.match(source,/useState\(\(\)=>todayInBogota\(\)\)/);
 assert.doesNotMatch(source,/setSelectedOrderDate\(todayInBogota\(\)\);setOwnerServiceFilter\(''\)/);
 assert.match(source,/orderDaysTrackRef\.current/);
 assert.match(source,/selectedOrderDayRef\.current/);
 assert.match(source,/\[0,100,250,500,850(?:,\d+)+\]\.forEach/);
 assert.match(source,/dayRect\.left-trackRect\.left/);
 assert.match(source,/track\.scrollLeft=target/);
});

test('el recordatorio de recogida desaparece instantáneamente antes de sincronizar con el servidor',async()=>{
 const source=await read('../src/components/RentalOperations.jsx');
 const reminder=source.slice(source.indexOf('{activePickupReminder&&'),source.indexOf('{customerBookOpen&&'));
 assert.ok(reminder.indexOf('setActivePickupReminder(null)')<reminder.indexOf("api('/rentals?business_id="));
 assert.match(reminder,/dismissedPickupReminders\.current\.add\(key\)/);
 assert.match(reminder,/r360_pickup_reminders_dismissed_/);
 assert.match(source,/pickupSaved=JSON\.parse\(localStorage\.getItem\(pickupKey\)\|\|'\[\]'\)/);
 assert.match(source,/!dismissedPickupReminders\.current\.has\(o\.id\+':due'\)/);
 assert.match(source,/!dismissedPickupReminders\.current\.has\(o\.id\+':15m'\)/);
 assert.doesNotMatch(reminder,/await refresh\(businessId\)/);
});

test('todos los hooks de navegación se declaran antes de las salidas anticipadas de autenticación',async()=>{
 const app=await read('../src/App.jsx');
 const hook=app.indexOf('const tabScrollPositions=useRef(new Map())');
 const authReturn=app.indexOf('if(!authChecked)return');
 const publicReturn=app.indexOf('if(!user)return');
 assert.ok(hook>=0&&authReturn>=0&&publicReturn>=0);
 assert.ok(hook<authReturn&&hook<publicReturn);
});




test('los tres textos del encabezado de Inteligencia Global contrastan sobre fondo claro',async()=>{
 const jsx=await read('../src/components/DashboardInsights.jsx');
 const css=await read('../src/components/DashboardInsights.css');
 assert.match(jsx,/global\?'INTELIGENCIA GLOBAL · SÚPER ADMINISTRADOR'/);
 assert.match(jsx,/global\?'Así se mueve Refrigeración 360°'/);
 assert.match(jsx,/global\?'Actividad consolidada de todas las empresas registradas, servicios y alquileres de la plataforma\.'/);
 assert.match(css,/dashboard-intelligence\.dashboard-intelligence--global \.di-heading \.di-eyebrow\{color:#087f79!important\}/);
 assert.match(css,/dashboard-intelligence\.dashboard-intelligence--global \.di-heading h2\{color:#102338!important\}/);
 assert.match(css,/dashboard-intelligence\.dashboard-intelligence--global \.di-heading p\{color:#526477!important\}/);
});


test('GET de equipo y permisos no ejecuta migraciones de esquema',async()=>{
 const users=await read('../server/api/users/index.js');
 const permissions=await read('../server/api/permissions/index.js');
 const usersGet=users.slice(users.indexOf("if (req.method === 'GET')"),users.indexOf("if (req.method === 'POST')"));
 const permissionsGet=permissions.slice(permissions.indexOf("if (req.method === 'GET')"),permissions.indexOf("// La consulta de permisos"));
 assert.doesNotMatch(usersGet,/ensureSchema\(/);
 assert.doesNotMatch(permissionsGet,/ensureSchema\(/);
 assert.match(users,/\/\/ Las lecturas no deben ejecutar migraciones DDL/);
 assert.match(permissions,/\/\/ La consulta de permisos es de solo lectura/);
});


test('rediseño visual de unidad de negocio queda limitado a la tarjeta del administrador',async()=>{
 const css=await read('../src/components/RentalOperations.css');
 const jsx=await read('../src/components/RentalOperations.jsx');
 assert.match(css,/\.rental-admin:not\(\.rental-worker-view\)>\.rental-admin-hero/);
 assert.match(css,/\.rental-admin:not\(\.rental-worker-view\)>\.rental-admin-hero \.rental-business-tools select/);
 assert.match(jsx,/onChange=\{e=>\{setSelected\(null\);refresh\(e\.target\.value\)\}\}/);
 assert.match(jsx,/onClick=\{\(\)=>setShowBusinessCreate\(true\)\}/);
 assert.match(jsx,/onClick=\{onMenuClick\}/);
});


test('el canal SSE de solo lectura nunca ejecuta migraciones DDL',async()=>{
 const source=await read('../server/api/events.js');
 assert.doesNotMatch(source,/ensureSchema|ensureRentalSchema/);
 assert.match(source,/requireUser\(req\)/);
 assert.match(source,/listener\.listen\('r360_events'/);
});

test('la consulta de alquileres no ejecuta migraciones ni vencimientos en GET',async()=>{
 const source=await read('../server/api/rentals/index.js');
 assert.match(source,/if\(req\.method!=='GET'\)\{await ensureSchema\(\);await ensureRentalSchema\(\);\}/);
 assert.match(source,/expireStaleRentalAssignments\(sql,\{limit:100\}\)/);
 const wrapper=source.slice(source.indexOf('export default async function'));
 const getBranch=wrapper.slice(wrapper.indexOf("if(req.method==='GET'"),wrapper.indexOf("if(['POST','PATCH'].includes(req.method))"));
 assert.doesNotMatch(getBranch,/ensureSchema|ensureRentalSchema/);
 assert.match(getBranch,/dispatchPendingRentalAssignments/);
 assert.match(wrapper,/await rentalHandler\(req,res\);[\s\S]*?if\(req\.method==='GET'&&businessId\)[\s\S]*?expireStaleRentalAssignments/);
});
test('la lista de solicitudes de lavadora se mantiene dentro de la respuesta de refresco del panel',async()=>{
 const source=await read('../server/api/rentals/index.js');
 assert.match(source,/const publicRequests=canManage\?/);
 assert.match(source,/workers,publicRequests\}\);/);
 const ui=await read('../src/components/RentalOperations.jsx');
 assert.match(ui,/<RentalPublicRequests requests=\{data\.publicRequests\|\|\[\]\}/);
 assert.match(ui,/realtimeRefreshTimer\.current=window\.setTimeout/);
});

test('Android browser back navigates within the app instead of leaving the current tab',async()=>{
 const app=await read('../src/App.jsx');
 assert.match(app,/window\.history\.pushState\(\{r360Navigation:'r360-navigation',tab:target\}/);
 assert.match(app,/window\.addEventListener\('popstate',handleBack\)/);
 assert.match(app,/setTabState\(previousTab&&previousTab!==tab\?previousTab:'dashboard'\)/);
});
