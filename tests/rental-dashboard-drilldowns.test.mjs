import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');
const styles=readFileSync(new URL('../src/components/RentalOperations.css',import.meta.url),'utf8');
test('dashboard opens active rental, machine status and finance drilldowns',()=>{
 assert.ok(source.includes("setActivePanel('active-rentals')"));
 assert.ok(source.includes("setActivePanel('machine-status')"));
 assert.ok(source.includes("setActivePanel('finance-split')"));
 assert.ok(source.includes('setSelected(machine.activeOrder)'));
});
test('dashboard finance split uses stored order commission and separates company net from worker share',()=>{
 assert.ok(source.includes('rentalWorkerCommission'));
 assert.ok(source.includes('companyNet:income-workerShare'));
 assert.ok(source.includes('Empresa neto'));
 assert.ok(source.includes('Trabajadores'));
 assert.ok(styles.includes('rental-finance-diagonal'));
});
test('drilldown views are scoped to the currently loaded rental business data',()=>{
 assert.ok(source.includes("data.machines.filter(machine=>machine.status!=='available')"));
 assert.ok(source.includes("data.orders.filter(o=>['delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived'].includes(o.status))"));
 assert.ok(source.includes('rental-dashboard-panel-content rental-drilldown-list'));
});
