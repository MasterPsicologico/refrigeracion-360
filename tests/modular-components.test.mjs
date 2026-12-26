import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=p=>readFile(new URL(p,import.meta.url),'utf8');
test('App conserva interfaces de perfil, órdenes y asignación',async()=>{
 const app=await read('../src/App.jsx');
 for(const x of ["import MyProfile from './components/profile/MyProfile.jsx'","import Orders from './components/orders/Orders.jsx'","import AssignmentModal from './components/orders/AssignmentModal.jsx'"])assert.ok(app.includes(x));
 assert.match(app,/<MyProfile\\b/);assert.match(app,/<Orders\\b/);assert.match(app,/<AssignmentModal\\b/);
 for(const p of ['../src/components/profile/MyProfile.jsx','../src/components/orders/Orders.jsx','../src/components/orders/AssignmentModal.jsx'])assert.match(await read(p),/export default function/);
});
