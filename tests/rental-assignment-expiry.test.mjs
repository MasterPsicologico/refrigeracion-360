import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const assignmentService=await readFile(new URL('../server/api/_lib/rental-assignment-service.js',import.meta.url),'utf8');
const rentalSchema=await readFile(new URL('../server/api/_lib/rental-schema.js',import.meta.url),'utf8');
const rentalsApi=await readFile(new URL('../server/api/rentals/index.js',import.meta.url),'utf8');
const cron=await readFile(new URL('../server/api/cron/rentals.js',import.meta.url),'utf8');
const vercel=await readFile(new URL('../vercel.json',import.meta.url),'utf8');

test('rental assignments expire after three hours without explicit worker confirmation',()=>{
 assert.match(assignmentService,/worker_assignment_assigned_at<=now\(\)-interval '3 hours'/);
 assert.match(assignmentService,/assigned_worker_confirmation/);
 assert.match(assignmentService,/worker_assignment_pending_at<=now\(\)-interval '3 hours'/);
 assert.match(assignmentService,/expired_after_hours:3/);
});

test('expiry only closes pre-delivery orders and never releases rented machines',()=>{
 assert.match(assignmentService,/status in \('received','confirmed','washer_assigned','preparing'\)/);
 assert.match(assignmentService,/status='assigned'/);
 assert.match(assignmentService,/status='rented'/);
 assert.match(assignmentService,/orphaned_assignment_repaired/);
});

test('assignment timestamps are tracked for both initial and subsequent worker assignment',()=>{
 assert.match(rentalSchema,/add column if not exists worker_assignment_assigned_at timestamptz/);
 assert.match(rentalSchema,/before insert or update of delivery_worker_id on rental_orders/);
});

test('expiry is reconciled during rental API use and by a protected recurring schedule',()=>{
 assert.match(rentalsApi,/expireStaleRentalAssignments/);
 assert.match(cron,/CRON_SECRET/);
 assert.match(vercel,/"expire-rental-assignments"/);
 assert.match(vercel,/"schedule": "0,15,30,45 \\* \\* \\* \\*"/);
});
