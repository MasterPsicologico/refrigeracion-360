import test from "node:test";
import assert from "node:assert/strict";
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
  const pkg = JSON.parse((awaitImport("node:fs")).readFileSync("package.json", "utf8"));
  assert.match(pkg.scripts.build, /ci-audit\.mjs/);
  assert.match(pkg.scripts.build, /vite build/);
  assert.match(pkg.scripts.test, /node --test/);
});
function awaitImport(name) { return requireShim(name); }
function requireShim(name) {
  if (name === "node:fs") return { readFileSync: (awaitImportFs => awaitImportFs)("node:fs") };
  throw new Error("Módulo no permitido");
}
