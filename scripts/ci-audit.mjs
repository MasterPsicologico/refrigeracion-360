import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const errors = [];
const warnings = [];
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
  const candidates = [base, base + ".js", base + ".mjs", base + ".json", path.posix.join(base, "index.js")];
  return candidates.find(exists);
}

const apiFiles = walk("server/api").filter((file) => /\.(?:mjs|cjs|js)$/.test(file));
const endpointFiles = apiFiles.filter((file) => !file.startsWith("server/api/_lib/"));
const routerFile = "api/index.js";

if (!exists(routerFile)) {
  errors.push("No existe api/index.js, el enrutador principal de Vercel.");
} else {
  const router = read(routerFile);
  const allSourceFiles = [...apiFiles, routerFile];
  let checkedImports = 0;

  for (const file of allSourceFiles) {
    const source = read(file);
    const importPattern = /(?:\\bfrom\\s*|\\bimport\\s*\\()\\s*["']([^"']+)["']/g;
    for (const match of source.matchAll(importPattern)) {
      const specifier = match[1];
      if (!specifier.startsWith(".")) continue;
      checkedImports += 1;
      if (!resolveRelative(file, specifier)) {
        errors.push(file + ": import relativo sin destino: " + specifier);
      }
    }
  }

  const routedTargets = new Set();
  const dynamicImportPattern = /import\\(\\s*["']([^"']+)["']\\s*\\)/g;
  for (const match of router.matchAll(dynamicImportPattern)) {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(routerFile), match[1]));
    if (!exists(target)) errors.push(routerFile + ": destino de import dinámico inexistente: " + match[1]);
    else routedTargets.add(target);
  }

  for (const endpoint of endpointFiles) {
    if (!routedTargets.has(endpoint)) {
      errors.push("Endpoint sin registro en api/index.js: " + endpoint);
    }
  }

  const routeLines = router.split("\\n").filter((line) => /\\/api\\//.test(line));
  if (routeLines.length === 0) errors.push("No se detectaron rutas /api/ en el enrutador.");
  console.log("Imports relativos comprobados: " + checkedImports);
  console.log("Módulos API comprobados: " + apiFiles.length);
  console.log("Endpoints que deben estar conectados: " + endpointFiles.length);
  console.log("Destinos importados por el enrutador: " + routedTargets.size);
}

const workflowPath = ".github/workflows/build.yml";
if (!exists(workflowPath)) errors.push("Falta el workflow obligatorio .github/workflows/build.yml.");
else if (!read(workflowPath).includes("node scripts/ci-audit.mjs")) {
  errors.push("El workflow build.yml no ejecuta la auditoría automática.");
}

const ownersPath = ".github/CODEOWNERS";
if (!exists(ownersPath)) errors.push("Falta .github/CODEOWNERS para proteger el sistema de auditoría.");
else {
  const owners = read(ownersPath);
  for (const required of ["/.github/workflows/*", "/.github/CODEOWNERS", "/scripts/ci-audit.mjs", "/api/index.js"]) {
    if (!owners.includes(required)) errors.push("CODEOWNERS no protege: " + required);
  }
}

if (errors.length) {
  console.error("\\nAUDITORÍA FALLIDA:");
  for (const error of errors) console.error(" - " + error);
  process.exit(1);
}

console.log("\\nAUDITORÍA DE RUTAS Y DEPENDENCIAS: CORRECTA");
console.log("La compilación puede continuar.");
