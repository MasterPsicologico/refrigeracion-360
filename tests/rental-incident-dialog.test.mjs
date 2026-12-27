import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL(path,import.meta.url),'utf8');
test('incidencias conserva tipos, validación y registro API dentro del controlador',async()=>{
 const parent=await read('../src/components/RentalOperations.jsx');
 const dialog=await read('../src/components/rentals/RentalIncidentDialog.jsx');
 assert.match(parent,/React\.lazy\(\(\)=>import\('\.\/rentals\/RentalIncidentDialog\.jsx'\)\)/);
 assert.match(parent,/action:'report_incident'/);
 assert.match(parent,/<RentalIncidentDialog incidentOrder=\{incidentOrder\}/);
 assert.match(dialog,/minLength=\{5\}/);
 for(const type of ['customer_unavailable','wrong_address','delivery_issue','pickup_issue','machine_damage','schedule_change','other'])assert.ok(dialog.includes(type));
 assert.match(dialog,/onSubmit=\{onSubmit\}/);
 assert.doesNotMatch(dialog,/fetch\(|rentalApi|business_id/);
});
