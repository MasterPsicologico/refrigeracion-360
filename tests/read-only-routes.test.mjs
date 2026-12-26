import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('las consultas GET de servicios y salud de notificaciones no ejecutan migraciones de esquema', async () => {
  const services = await readFile(new URL('../server/api/services/index.js', import.meta.url), 'utf8');
  const health = await readFile(new URL('../server/api/notifications/health.js', import.meta.url), 'utf8');

  const servicesGet = services.slice(services.indexOf("if(req.method==='GET')"), services.indexOf("const user=await requireUser(req);if(user.role!=='owner')"));
  assert.doesNotMatch(servicesGet, /ensureSchema\s*\(/);
  assert.match(services, /await ensureSchema\(\);\s*const user=await requireUser\(req\);if\(user\.role!=='owner'\)/);

  const healthGet = health.slice(health.indexOf("if(req.method==='GET')"), health.indexOf("if(!only(req,res,'POST'))"));
  assert.doesNotMatch(healthGet, /ensureSchema\s*\(/);
  assert.match(health, /if\(!only\(req,res,'POST'\)\)return;\s*await ensureSchema\(\);/);
});
