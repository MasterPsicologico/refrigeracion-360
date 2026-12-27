import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL(path,import.meta.url),'utf8');
test('equipo de alquiler conserva permisos por empresa y delega cambios al servidor',async()=>{
 const parent=await read('../src/components/RentalOperations.jsx');
 const panel=await read('../src/components/rentals/RentalBusinessTeamPanel.jsx');
 assert.match(parent,/<RentalBusinessTeamPanel canManage=\{data\.canManage\}/);
 assert.match(parent,/onRoleChange=\{updateMemberRole\}/);
 assert.match(parent,/onAvailabilityChange=\{setWorkerAvailability\}/);
 assert.match(parent,/onRemove=\{removeMember\}/);
 assert.match(panel,/if\(!canManage\|\|!members\.length\)return null/);
 assert.match(panel,/business\?\.membership_role==='owner'/);
 assert.match(panel,/member\.account_role==='owner'/);
 assert.match(panel,/onRoleChange\(member,event\.target\.value\)/);
 assert.doesNotMatch(panel,/fetch\(|rentalApi|business_id/);
});
