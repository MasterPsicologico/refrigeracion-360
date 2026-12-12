import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const errors = [];
const exists = (file) => fs.existsSync(path.join(root, file));
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
function walk(dir) {
  const absolute = path.join(root, dir);
  if (!fs.existsSync(absolute)) return [];
  return fs.readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    const relative = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) return walk(relative);
    return entry.isFile() ? [relative] : [];
  });
}
function resolveRelative(from, specifier) {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), specifier));
  const candidates = [base, ...[".js",".jsx",".mjs",".cjs",".ts",".tsx",".json",".css",".scss",".svg",".png",".jpg",".webp"].map(ext => base + ext),
    ...["index.js","index.jsx","index.ts","index.tsx"].map(name => path.posix.join(base,name))];
  return candidates.find(exists);
}
const sourceFiles = [...walk("src"), ...walk("server/api"), "api/index.js"].filter(file => /\.(?:mjs|cjs|js|jsx|ts|tsx)$/.test(file));
const apiFiles = walk("server/api").filter(file => /\.(?:mjs|cjs|js)$/.test(file));
const endpointFiles = apiFiles.filter(file => !file.startsWith("server/api/_lib/"));
const routerFile = "api/index.js";
let checkedImports = 0;
for (const file of sourceFiles) {
  const source = read(file);
  const importPattern = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)["']([^"']+)["']/g;
  for (const match of source.matchAll(importPattern)) {
    const specifier = match[1];
    if (!specifier.startsWith(".")) continue;
    checkedImports++;
    if (!resolveRelative(file, specifier)) errors.push(file + ": import relativo sin destino: " + specifier);
  }
}
if (!exists(routerFile)) errors.push("No existe api/index.js, el enrutador principal de Vercel.");
else {
  const router = read(routerFile), routedTargets = new Set();
  for (const match of router.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)) {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(routerFile), match[1]));
    if (!exists(target)) errors.push(routerFile + ": destino de import dinámico inexistente: " + match[1]);
    else routedTargets.add(target);
  }
  for (const endpoint of endpointFiles) if (!routedTargets.has(endpoint)) errors.push("Endpoint sin registro en api/index.js: " + endpoint);
  if (!router.split("\n").some(line => /\/api\//.test(line))) errors.push("No se detectaron rutas /api/ en el enrutador.");
  console.log("Endpoints API: " + endpointFiles.length + " | destinos conectados: " + routedTargets.size);
}
if (!exists("index.html")) errors.push("Falta index.html.");
else {
  const html = read("index.html");
  if (!/id=["']root["']/.test(html)) errors.push("index.html no contiene el contenedor #root de React.");
  if (!/name=["']viewport["']/.test(html)) errors.push("Falta meta viewport para experiencia móvil.");
}
if (!exists("src/main.jsx")) errors.push("Falta el punto de entrada src/main.jsx.");
if (!exists("src/style.css")) errors.push("Falta la hoja de estilos principal src/style.css.");
const workflowPath = ".github/workflows/build.yml";
if (!exists(workflowPath)) errors.push("Falta el workflow obligatorio build.yml.");
else for (const required of ["npm test", "npm run build", "npm run audit:routes", "npx playwright test"]) if (!read(workflowPath).includes(required)) errors.push("build.yml no incluye el control requerido: " + required);
const packagePath = "package.json";
if (!exists(packagePath)) errors.push("Falta package.json.");
else {
  const packageJson = JSON.parse(read(packagePath));
  if (!String(packageJson.scripts?.["audit:routes"] || "").includes("ci-audit.mjs")) errors.push("package.json no conecta audit:routes con scripts/ci-audit.mjs.");
}
for (const requiredFile of ["playwright.config.mjs", "tests/e2e/app.spec.mjs"]) if (!exists(requiredFile)) errors.push("Falta la prueba de navegador requerida: " + requiredFile);
const ownersPath = ".github/CODEOWNERS";
if (!exists(ownersPath)) errors.push("Falta .github/CODEOWNERS.");
else for (const required of ["/.github/workflows/*", "/.github/CODEOWNERS", "/scripts/ci-audit.mjs", "/api/index.js", "/scripts/repair-assistant.mjs", "/tests/*"]) if (!read(ownersPath).includes(required)) errors.push("CODEOWNERS no protege: " + required);
console.log("Imports locales comprobados (frontend + API): " + checkedImports);
if (errors.length) {
  console.error("\nAUDITORÍA FALLIDA:");
  for (const error of errors) console.error(" - " + error);
  process.exit(1);
}
console.log("\nAUDITORÍA ESTRUCTURAL: CORRECTA");
