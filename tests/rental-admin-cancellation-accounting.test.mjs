import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const api=readFileSync(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');
const analytics=readFileSync(new URL('../server/api/rentals/analytics.js',import.meta.url),'utf8');
const ui=readFileSync(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');

test('administrative cancellation is available for active and completed rental statuses',()=>{
 const block=api.slice(api.indexOf("if(action==='confirm'||action==='cancel')"),api.indexOf('// Legacy rentals'));
 for(const status of ['received','worker_en_route','delivered','pickup_arrived','collected','inspected','available'])assert.ok(block.includes("'"+status+"'"));
 assert.match(block,/status='cancelled',archived_at=now\(\)/);
});

test('cancelling a paid order reverses its accounting value and keeps a complete audit trail',()=>{
 const block=api.slice(api.indexOf("if(action==='confirm'||action==='cancel')"),api.indexOf('// Legacy rentals'));
 assert.match(block,/payment_status=case when payment_status='paid' then 'refunded' else payment_status end/);
 assert.match(block,/'payment_reversed'/);
 assert.match(block,/'administrator_order_cancelled'/);
 for(const field of ['administrator_name','customer_name','customer_phone','total_amount','payment_reversed'])assert.ok(block.includes(field));
 assert.match(analytics,/const paid=valid\.filter\(o=>o\.payment_status==='paid'\)/);
});

test('deleting a card also cancels its task, reverses paid income and records administrator/customer/amount',()=>{
 const block=api.slice(api.indexOf("if(action==='delete_order')"),api.indexOf("if(action==='adjust_financials')"));
 assert.match(block,/status='cancelled'/);
 assert.match(block,/payment_status=case when payment_status='paid' then 'refunded' else payment_status end/);
 assert.match(block,/'order_card_archived'/);
 assert.match(block,/administrator_name/);
 assert.match(block,/customer_name/);
 assert.match(block,/total_amount/);
 assert.match(block,/worker_task_preserved:false/);
});

test('washer status opens the latest associated order instead of routing to inventory',()=>{
 assert.match(ui,/activeOrder:related\.find\([\s\S]*?\)\|\|related\[0\]\|\|null/);
 assert.match(ui,/setSelected\(machine\.activeOrder\)/);
  assert.match(ui,/onClick=\{\(\)=>cancelRentalOrder\(o\)\}/);
 assert.doesNotMatch(ui,/onClick=\{\(\)=>setActivePanel\('inventory'\)\}>Revisar equipo/);
});
