import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL(path,import.meta.url),'utf8');
test('editor de programación mantiene validación de horario y confirma persistencia desde el controlador',async()=>{
 const parent=await read('../src/components/RentalOperations.jsx');
 const editor=await read('../src/components/rentals/RentalScheduleEditor.jsx');
 assert.match(parent,/React\.lazy\(\(\)=>import\('\.\/rentals\/RentalScheduleEditor\.jsx'\)\)/);
 assert.match(parent,/action:'adjust_rental_schedule'/);
 assert.match(parent,/const verified=await api\('\/rentals\?business_id=/);
 assert.match(parent,/<RentalScheduleEditor scheduleEditor=\{scheduleEditor\}/);
 assert.match(editor,/minHours/);
 assert.match(editor,/scheduleDraft\.duration_mode==='fixed'/);
 assert.match(editor,/onSubmit=\{onSubmit\}/);
 assert.doesNotMatch(editor,/fetch\(|rentalApi|business_id/);
});
