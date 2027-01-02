import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');
const styles=readFileSync(new URL('../src/components/RentalOperations.css',import.meta.url),'utf8');
test('dashboard opens active rental, machine status and finance drilldowns',()=>{assert.match(source,/active-rentals/);assert.match(source,/machine-status/);assert.match(source,/finance-split/);assert.match(source,/setSelected\\(machine\\.activeOrder\\)/)});
test('dashboard finance split uses each order stored commission and separates company net from worker share',()=>{assert.match(source,/rentalWorkerCommission/);assert.match(source,/companyNet:income-workerShare/);assert.match(source,/Empresa neto/);assert.match(source,/Trabajadores/);assert.match(styles,/rental-finance-diagonal/)});
test('drilldown views are scoped to the currently loaded rental business data',()=>{assert.match(source,/data\\.machines\\.filter/);assert.match(source,/data\\.orders\\.filter/);assert.match(source,/rental-dashboard-panel-content rental-drilldown-list/)});
