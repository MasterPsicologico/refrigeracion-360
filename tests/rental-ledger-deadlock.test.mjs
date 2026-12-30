import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read=path=>readFile(new URL(path,import.meta.url),'utf8');

test('base and rental schema initializers share a blocking advisory lock',async()=>{
 const base=await read('../server/api/_lib/schema.js');
 const rental=await read('../server/api/_lib/rental-schema.js');
 assert.match(base,/pg_advisory_xact_lock\(36020261123\)/);
 assert.match(rental,/pg_advisory_xact_lock\(36020261123\)/);
 assert.doesNotMatch(base,/pg_try_advisory_xact_lock/);
 assert.doesNotMatch(rental,/pg_try_advisory_xact_lock/);
 assert.match(rental,/import \{ensureSchema\} from '\.\/schema\.js'/);
 assert.match(rental,/await ensureSchema\(\)/);
});

test('customer book retries transient PostgreSQL deadlocks during first load',async()=>{
 const component=await read('../src/components/RentalCustomerBook.jsx');
 assert.match(component,/isTransientDatabaseConflict/);
 assert.match(component,/apiWithRetry\('/);
 assert.match(component,/attempt>=2/);
});
