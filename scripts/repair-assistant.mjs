import fs from "node:fs";
import path from "node:path";

const findings = [];
const exists = (file) => fs.existsSync(path.join(process.cwd(), file));
const read = (file) => fs.readFileSync(path.join(process.cwd(), file), "utf8");
function add(id, severity, area, evidence, recommendation, automatic) {
  findings.push({ id, severity, area, evidence, recommendation, automatic, approvalRequired: !automatic });
}
if (!exists("index.html")) add("WEB-001","critical","interfaz","No existe index.html","Restaurar el punto de entrada desde control de versiones.",false);
else {
  const html = read("index.html");
  if (!/name=["']viewport["']/.test(html)) add("UX-001","high","experiencia móvil","No se encontró meta viewport","Añadir meta viewport y validar en navegador móvil.",false);
  if (!/id=["']root["']/.test(html)) add("WEB-002","critical","interfaz","No se encontró #root","Revisar el montaje React antes de tocar el HTML.",false);
}
if (!exists("src/style.css")) add("UX-002","high","estilos","No existe src/style.css","Recuperar estilos desde un commit conocido.",false);
else if (!/@media\s*\(/.test(read("src/style.css"))) add("UX-003","medium","responsive","No se detectaron media queries en la hoja principal","Revisar responsive manualmente; el detector no puede juzgar el diseño visual.",false);
if (!exists("api/index.js")) add("API-001","critical","API","No existe api/index.js","Restaurar el router desde un commit estable; no generar rutas a ciegas.",false);
const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  mode: "diagnóstico de solo lectura",
  policy: "No modifica archivos, base de datos, secretos ni despliegues. No aplica reparaciones críticas automáticamente.",
  summary: { findings: findings.length, critical: findings.filter(x=>x.severity==="critical").length, high: findings.filter(x=>x.severity==="high").length },
  findings
};
const json = JSON.stringify(report, null, 2);
if (process.argv.includes("--json")) console.log(json);
else {
  console.log("ASISTENTE DE REPARACIÓN · DIAGNÓSTICO DE SOLO LECTURA");
  console.log("Hallazgos: " + report.summary.findings + " | críticos: " + report.summary.critical + " | altos: " + report.summary.high);
  for (const item of findings) console.log("[" + item.severity.toUpperCase() + "] " + item.id + " · " + item.area + ": " + item.evidence + " → " + item.recommendation);
  if (!findings.length) console.log("Sin hallazgos estructurales en las reglas configuradas. Esto no certifica el funcionamiento visual ni funcional.");
  console.log("No se aplicó ningún cambio.");
}
