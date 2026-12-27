import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

 test('rental API importa apiUrl y el calendario horizontal admite gesto táctil',async()=>{
 const api=await readFile(new URL('../src/lib/rental-api.js',import.meta.url),'utf8');
 const css=await readFile(new URL('../src/components/RentalOperations.css',import.meta.url),'utf8');
 assert.match(api,/import\s*\{\s*apiUrl\s*\}\s*from\s*['"]\.\/api-url\.js['"]/);
 assert.match(css,/\.rental-calendar-strip\{[^}]*touch-action:pan-x pan-y/);
 assert.match(css,/\.rental-calendar-strip\{[^}]*-webkit-overflow-scrolling:touch/);
 });
