import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL(path,import.meta.url),'utf8');
test('órdenes separadas conservan contratos de estado, asignación y API',async()=>{
 const app=await read('../src/App.jsx'),module=await read('../src/components/orders/Orders.jsx');
 assert.match(app,/import Orders from '.\/components\/orders\/Orders\.jsx'/);
 assert.match(app,/<Orders\b/);
 for(const contract of ['changeStatus','assignOrder','openAssignment','deleteOrder','states','/orders/','/attachments'])assert.ok(module.includes(contract));
 assert.match(module,/export default function Orders\(\{orders,admin,technician,members,changeStatus,assignOrder,openAssignment,deleteOrder\}\)/);
 assert.doesNotMatch(app,/function OrderCard\(/);
});
test('perfil y asignación son módulos aislados',async()=>{
 const app=await read('../src/App.jsx'),profile=await read('../src/components/profile/MyProfile.jsx'),assignment=await read('../src/components/orders/AssignmentModal.jsx');
 assert.match(app,/import MyProfile from '.\/components\/profile\/MyProfile\.jsx'/);
 assert.match(app,/import AssignmentModal from '.\/components\/orders\/AssignmentModal\.jsx'/);
 assert.match(profile,/export default function MyProfile/);
 for(const contract of ['onAssign(order.id,workerId)','onCreateWorker','onClose','order.assigned_to'])assert.ok(assignment.includes(contract));
});
