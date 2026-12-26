import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL(path,import.meta.url),'utf8');

test('el panel de inventario conserva el límite de permisos y delega mutaciones',async()=>{
 const parent=await read('../src/components/RentalOperations.jsx');
 const panel=await read('../src/components/rentals/RentalInventoryPanel.jsx');
 assert.ok(parent.includes("import RentalInventoryPanel from './rentals/RentalInventoryPanel.jsx'"));
 assert.ok(parent.includes('<RentalInventoryPanel canManage={data.canManage}'));
 assert.match(panel,/if\(!canManage\)return null/);
 for(const prop of ['machines','filteredMachines','inventoryTotals','busy','onUpdateMachine','onEditMachine','onArchiveMachine'])assert.ok(panel.includes(prop));
 assert.ok(!panel.includes("fetch("));
 assert.ok(!panel.includes("rentalApi"));
 assert.match(panel,/\['rented','assigned'\]\.includes\(machine\.status\)/);
});
