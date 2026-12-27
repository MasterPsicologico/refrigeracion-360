import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const me = fs.readFileSync(new URL('../server/api/auth/me.js', import.meta.url), 'utf8');
const platform = fs.readFileSync(new URL('../server/api/_lib/platform-access.js', import.meta.url), 'utf8');

test('GET /auth/me autentica sin ejecutar migraciones generales', () => {
  const getBranch = me.indexOf("if(req.method==='GET')");
  const patchBranch = me.indexOf("if(!only(req,res,'PATCH'))");
  const migration = me.indexOf('await ensureSchema();');
  assert.ok(getBranch >= 0 && patchBranch > getBranch && migration > patchBranch);
  assert.equal(me.slice(0, getBranch).includes('await ensureSchema();'), false);
});

test('la comprobación de superadministrador no ejecuta DDL ni consultas adicionales', () => {
  const start = platform.indexOf('export async function isPlatformSuperAdmin(user)');
  const end = platform.indexOf('export async function requirePlatformSuperAdmin', start);
  const implementation = platform.slice(start, end);
  assert.ok(implementation.includes('configuredUsername.toLowerCase()'));
  assert.ok(implementation.includes('user.username'));
  assert.equal(implementation.includes('ensurePlatformSuperAdminSchema()'), false);
  assert.equal(implementation.includes('db()'), false);
});
