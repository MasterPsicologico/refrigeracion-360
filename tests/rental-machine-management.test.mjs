import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read=path=>readFile(new URL(path,import.meta.url),'utf8');

test('el inventario incorpora archivo lógico y fecha de mantenimiento sin borrar el historial',async()=>{
 const schema=await read('../server/api/_lib/rental-schema.js');
 const api=await read('../server/api/rentals/index.js');
 assert.match(schema,/add column if not exists archived_at timestamptz/);
 assert.match(schema,/add column if not exists next_maintenance_at date/);
 assert.match(api,/m\.archived_at is null/);
 assert.match(api,/next_maintenance_at/);
});

test('editar o retirar una lavadora exige administrador y limita la consulta a su empresa y organización',async()=>{
 const api=await read('../server/api/rentals/machines.js');
 assert.match(api,/requireUser/);
 assert.match(api,/rentalBusinessAccess/);
 assert.match(api,/if\(!access\.canManage\)/);
 assert.match(api,/organization_id=\$\{access\.business\.organization_id\}/);
 assert.match(api,/rental_business_id=\$\{access\.business\.id\}/);
 assert.match(api,/archived_at is null/);
});

test('retirar una lavadora bloquea alquileres activos y conserva un evento auditable',async()=>{
 const api=await read('../server/api/rentals/machines.js');
 assert.match(api,/status not in \('available','cancelled'\)/);
 assert.match(api,/No puedes retirar esta lavadora porque tiene un alquiler activo/);
 assert.match(api,/set archived_at=now\(\),status='inactive'/);
 assert.match(api,/machine_archived/);
 assert.match(api,/sql\.begin\(async tx/);
});

test('editar ficha valida código duplicado y protege equipos alquilados o asignados',async()=>{
 const api=await read('../server/api/rentals/machines.js');
 assert.match(api,/action==='update'/);
 assert.match(api,/asset_code=\$\{code\}/);
 assert.match(api,/Ya existe otro equipo activo con ese código/);
 assert.match(api,/No puedes editar los datos de un equipo asignado o alquilado/);
 assert.match(api,/machine_updated/);
});

test('la interfaz permite buscar, editar y retirar con confirmación y mantiene el historial',async()=>{
 const ui=await read('../src/components/RentalOperations.jsx');
 const inventory=await read('../src/components/rentals/RentalInventoryPanel.jsx');
 assert.match(ui,/filteredMachines/);
 assert.match(ui,/openMachineEditor/);
 assert.match(ui,/archiveMachine/);
 assert.match(ui,/window\.confirm/);
 assert.match(ui,/RentalInventoryPanel/);
 assert.match(inventory,/Retirar equipo del inventario/);
 assert.match(inventory,/aria-label=\{'Eliminar '\+machine\.asset_code\}/);
 assert.match(inventory,/Historial/);
});


test('administración confirma o cancela pedidos con cambios persistentes y conserva el historial',async()=>{
 const api=await read('../server/api/rentals/index.js');
 const ui=await read('../src/components/RentalOperations.jsx');
 assert.match(api,/if\(action==='confirm'\|\|action==='cancel'\)/);
 assert.match(api,/status='confirmed'/);
 assert.match(api,/status='cancelled',archived_at=now\(\)/);
 assert.match(api,/administrator_confirmation/);
 assert.match(api,/administrator_cancellation/);
 assert.match(api,/order_cancelled/);
 assert.match(ui,/managePendingOrder\('confirm'\)/);
 assert.match(ui,/managePendingOrder\('cancel'\)/);
 assert.match(ui,/¿Cancelar definitivamente este pedido\?/);
});
