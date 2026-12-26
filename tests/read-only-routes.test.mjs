import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('las consultas GET de servicios y salud de notificaciones no ejecutan migraciones de esquema', async () => {
  const services = await readFile(new URL('../server/api/services/index.js', import.meta.url), 'utf8');
  const health = await readFile(new URL('../server/api/notifications/health.js', import.meta.url), 'utf8');

  const servicesGetStart = services.indexOf("if(req.method==='GET')");
  const servicesWriteSchema = services.indexOf('await ensureSchema();', servicesGetStart);
  assert.notEqual(servicesGetStart, -1);
  assert.notEqual(servicesWriteSchema, -1);
  assert.doesNotMatch(services.slice(servicesGetStart, servicesWriteSchema), /ensureSchema\\s*\\(/);

  const healthGetStart = health.indexOf("if(req.method==='GET')");
  const healthPostStart = health.indexOf("if(!only(req,res,'POST'))");
  assert.notEqual(healthGetStart, -1);
  assert.notEqual(healthPostStart, -1);
  assert.doesNotMatch(health.slice(healthGetStart, healthPostStart), /ensureSchema\\s*\\(/);
  assert.match(health.slice(healthPostStart), /if\\(!only\\(req,res,'POST'\\)\\)return;\\s*await ensureSchema\\(\\);/);
});
