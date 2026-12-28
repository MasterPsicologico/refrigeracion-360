import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const jsx=readFileSync(new URL('../src/components/RentalOperations.jsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/components/RentalOperations.css',import.meta.url),'utf8');
test('GPS and primary rental action share equal-width columns',()=>{assert.ok(jsx.includes('rental-worker-main-actions'));assert.ok(jsx.includes("'has-two'"));assert.ok(jsx.includes('>Iniciar recogida</button>'));assert.match(css,/rental-worker-main-actions\\.has-two\\{grid-template-columns:repeat\\(2,minmax\\(0,1fr\\)\\)\\}/);});
