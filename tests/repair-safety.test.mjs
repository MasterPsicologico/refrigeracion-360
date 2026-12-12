import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";

test("el asistente de reparación funciona en modo de solo lectura", () => {
  const result = spawnSync(process.execPath, ["scripts/repair-assistant.mjs", "--json"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.mode, "diagnóstico de solo lectura");
  assert.match(report.policy, /No modifica archivos/);
  assert.ok(Array.isArray(report.findings));
  for (const finding of report.findings) {
    assert.equal(finding.approvalRequired, true, "ninguna reparación propuesta se aplica sin aprobación");
    assert.ok(["critical","high","medium","low"].includes(finding.severity));
  }
});

test("la puerta de compilación y los controles de pruebas existen", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.match(pkg.scripts.build, /ci-audit\.mjs/);
  assert.match(pkg.scripts.build, /vite build/);
  assert.match(pkg.scripts.test, /node --test/);
});

test("los workflows mantienen la puerta de navegador y no dependen de un lockfile inexistente", () => {
  const build = fs.readFileSync(".github/workflows/build.yml", "utf8");
  const deploy = fs.readFileSync(".github/workflows/deploy.yml", "utf8");
  const hasLockfile = fs.existsSync("package-lock.json") || fs.existsSync("npm-shrinkwrap.json") || fs.existsSync("yarn.lock");
  if (!hasLockfile) {
    assert.doesNotMatch(build, /cache:\\s*npm/, "build.yml no debe activar caché npm sin lockfile");
    assert.doesNotMatch(deploy, /cache:\\s*npm/, "deploy.yml no debe activar caché npm sin lockfile");
  }
  assert.match(build, /npx playwright test/, "build.yml debe ejecutar las pruebas de navegador");
  assert.match(deploy, /npx playwright test/, "deploy.yml debe ejecutar las pruebas de navegador");
  assert.ok(fs.existsSync("playwright.config.mjs"));
  assert.ok(fs.existsSync("tests/e2e/app.spec.mjs"));
});
