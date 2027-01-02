import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');
const styles=readFileSync(new URL('../src/components/RentalOperations.css',import.meta.url),'utf8');

test('dashboard opens active rental, machine status and finance drilldowns',()=>{
 assert.match(source,/onClick=\{\(\)=>setActivePanel\('active-rentals'\)\}/);
 assert.match(source,/onClick=\{\(\)=>setActivePanel\('machine-status'\)\}/);
 assert.match(source,/onClick=\{\(\)=>setActivePanel\('finance-split'\)\}/);
 assert.match(source,/setSelected\(order\)/);
 assert.match(source,/setSelected\(machine\.activeOrder\)/);
});

test('dashboard finance split uses each order stored commission and separates company net from worker share',()=>{
 assert.match(source,/rentalWorkerCommission\(\{\.\.\.order,worker_commission_percent:order\.worker_commission_percent\?\?data\.settings\?\.worker_commission_percent\?\?30\},id\)/);
 assert.match(source,/companyNet:income-workerShare/);
 assert.match(source,/Empresa neto/);
 assert.match(source,/Trabajadores/);
 assert.match(styles,/rental-finance-diagonal/);
});

test('drilldown views are scoped to the currently loaded rental business data',()=>{
 assert.match(source,/data\.machines\.filter\(machine=>machine\.status!=='available'\)/);
 assert.match(source,/data\.orders\.filter\(o=>\['delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived'\]\.includes\(o\.status\)\)/);
 assert.match(source,/rental-dashboard-panel-content rental-drilldown-list/);
});
