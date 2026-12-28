import test from 'node:test';
import assert from 'node:assert/strict';
import {rentalDeliveryDate,rentalPickupDate,rentalOperationalDate,rentalOperationalDates} from '../src/lib/rental-domain.js';

test('la agenda muestra la entrega antes de entregar y la recogida cuando el alquiler ya está activo',()=>{
 const order={status:'confirmed',estimated_delivery_at:'2026-12-26T15:00:00.000Z',pickup_at:'2026-12-27T05:00:00.000Z'};
 assert.equal(rentalDeliveryDate(order),'2026-12-26');
 assert.equal(rentalPickupDate(order),'2026-12-27');
 assert.equal(rentalOperationalDate(order),'2026-12-26');
 order.status='pickup_scheduled';
 assert.equal(rentalOperationalDate(order),'2026-12-27');
 assert.deepEqual(rentalOperationalDates(order),['2026-12-27']);
});

test('un alquiler recogido permanece únicamente en la fecha real de recogida, aunque se haya registrado al día siguiente',()=>{
 const order={status:'collected',estimated_delivery_at:'2026-12-26T15:00:00.000Z',delivered_at:'2026-12-26T16:00:00.000Z',pickup_at:'2026-12-27T05:00:00.000Z',collected_at:'2026-12-28T18:00:00.000Z',created_at:'2026-12-28T15:00:00.000Z'};
 assert.equal(rentalOperationalDate(order),'2026-12-27');
 assert.deepEqual(rentalOperationalDates(order),['2026-12-27']);
});

test('una tarea de entrega no se desplaza a la fecha de recogida futura',()=>{
 const order={status:'preparing',estimated_delivery_at:'2026-12-26T15:00:00.000Z',pickup_at:'2026-12-27T05:00:00.000Z'};
 assert.equal(rentalOperationalDate(order),'2026-12-26');
 assert.deepEqual(rentalOperationalDates(order),['2026-12-26']);
});
