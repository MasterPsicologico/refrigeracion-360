export const config = { api: { bodyParser: false }, maxDuration: 60 };

// Load each endpoint only when requested. A failure while importing an unrelated
// module must never prevent the authentication endpoint from starting.
const routes = [
  ["/api/auth/login", () => import("../server/api/auth/login.js")],
  ["/api/auth/logout", () => import("../server/api/auth/logout.js")],
  ["/api/auth/me", () => import("../server/api/auth/me.js")],
  ["/api/auth/register-owner", () => import("../server/api/auth/register-owner.js")],
  ["/api/health", () => import("../server/api/health.js")],
  ["/api/cron/notifications", () => import("../server/api/cron/notifications.js")],
  ["/api/notifications/health", () => import("../server/api/notifications/health.js")],
  ["/api/ai/test", () => import("../server/api/ai/test.js")],
  ["/api/ai/knowledge", () => import("../server/api/ai/knowledge.js")],
  ["/api/ai/metrics", () => import("../server/api/ai/metrics.js")],
  ["/api/ai/playground", () => import("../server/api/ai/playground.js")],
  ["/api/ai/meta-readiness", () => import("../server/api/ai/meta-readiness.js")],
  ["/api/analytics/dashboard", () => import("../server/api/analytics/dashboard.js")],
  ["/api/dashboard", () => import("../server/api/dashboard.js")],
  ["/api/orders", () => import("../server/api/orders/index.js")],
  ["/api/customers", () => import("../server/api/customers/index.js")],
  ["/api/events", () => import("../server/api/events.js")],
  ["/api/rentals", () => import("../server/api/rentals/index.js")],
  ["/api/rental-notifications", () => import("../server/api/rental-notifications.js")],
  ["/api/rental-notifications/jobs", () => import("../server/api/rental-notifications/jobs.js")],
  ["/api/rentals/businesses", () => import("../server/api/rentals/businesses.js")],
  ["/api/rentals/analytics", () => import("../server/api/rentals/analytics.js")],
  ["/api/public/rental-request", () => import("../server/api/public/rental-request.js")],
  ["/api/rentals/settings", () => import("../server/api/rentals/settings.js")],
  ["/api/rentals/machines", () => import("../server/api/rentals/machines.js")],
  ["/api/rentals/customers", () => import("../server/api/rentals/customers.js")],
  ["/api/services", () => import("../server/api/services/index.js")],
  ["/api/payments", () => import("../server/api/payments/index.js")],
  ["/api/permissions", () => import("../server/api/permissions/index.js")],
  ["/api/public/attachments", () => import("../server/api/public/attachments.js")],
  ["/api/public/request", () => import("../server/api/public/request.js")],
  ["/api/public/review", () => import("../server/api/public/review.js")],
  ["/api/public/track", () => import("../server/api/public/track.js")],
  ["/api/technicians", () => import("../server/api/technicians/index.js")],
  ["/api/technicians/recommendations", () => import("../server/api/technicians/recommendations.js")],
  ["/api/users", () => import("../server/api/users/index.js")],
  ["/api/users/avatar", () => import("../server/api/users/avatar.js")],
  ["/api/whatsapp/conversations", () => import("../server/api/whatsapp/conversations.js")],
  ["/api/whatsapp/interactive-send", () => import("../server/api/whatsapp/interactive-send.js")],
  ["/api/whatsapp/send", () => import("../server/api/whatsapp/send.js")],
  ["/api/whatsapp/template-send", () => import("../server/api/whatsapp/template-send.js")],
  ["/api/whatsapp/webhook", () => import("../server/api/whatsapp/webhook.js")]
];

async function readJsonBody(req) {
  const type = String(req.headers["content-type"] || "").toLowerCase();
  if (!type.includes("application/json") || ["GET", "HEAD"].includes(req.method)) return;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 3 * 1024 * 1024) throw Object.assign(new Error("El cuerpo de la solicitud supera el límite permitido."), { status: 413 });
    chunks.push(Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) { req.body = {}; return; }
  try { req.body = JSON.parse(raw); }
  catch { throw Object.assign(new Error("El cuerpo JSON no es válido."), { status: 400 }); }
}

export default async function apiRouter(req, res) {
  // GitHub Pages and Vercel are separate origins. Only allow the published
  // Pages origin and an explicitly configured frontend origin.
  const allowedOrigins = new Set([
    process.env.GITHUB_PAGES_ORIGIN || "https://masterpsicologico.github.io",
    process.env.FRONTEND_ORIGIN
  ].filter(Boolean));
  const origin = req.headers.origin;
  // Allow this project's own Vercel deployment URLs (production and previews)
  // as well as the explicitly configured GitHub Pages frontend.
  const isProjectVercelOrigin = typeof origin === "string" &&
    /^https:\/\/refrigeracion-360(?:-[a-z0-9-]+)*\.vercel\.app$/i.test(origin);
  const originAllowed = Boolean(origin && (allowedOrigins.has(origin) || isProjectVercelOrigin));
  res.setHeader("Vary", "Origin");
  if (originAllowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
    res.setHeader("Access-Control-Max-Age", "86400");
  }
  if (req.method === "OPTIONS") {
    if (origin && !originAllowed) return res.status(403).json({ error: "Origen no autorizado." });
    return res.status(204).end();
  }
  try {
    const url = new URL(req.url, "http://localhost");
    const rewrittenPath = Array.isArray(req.query?.path) ? req.query.path.join("/") : req.query?.path;
    const rawPath = typeof rewrittenPath === "string" && rewrittenPath
      ? "/api/" + rewrittenPath.replace(/^\/+/, "")
      : url.pathname || "/api";
    const apiPath = rawPath === "/api" || rawPath.startsWith("/api/")
      ? rawPath
      : "/api" + (rawPath.startsWith("/") ? rawPath : "/" + rawPath);
    const pathname = apiPath.replace(/\/+$/, "") || "/api";
    req.query = { ...Object.fromEntries(url.searchParams.entries()), ...(req.query || {}) };
    delete req.query.path;

    let loader = routes.find(([path]) => path === pathname)?.[1];
    let match;
    if (!loader && (match = pathname.match(/^\/api\/orders\/([^/]+)\/availability$/))) {
      req.query.id = decodeURIComponent(match[1]);
      loader = () => import("../server/api/orders/[id]/availability.js");
    } else if (!loader && (match = pathname.match(/^\/api\/orders\/([^/]+)\/schedule$/))) {
      req.query.id = decodeURIComponent(match[1]);
      loader = () => import("../server/api/orders/[id]/schedule.js");
    } else if (!loader && (match = pathname.match(/^\/api\/orders\/([^/]+)\/attachments$/))) {
      req.query.id = decodeURIComponent(match[1]);
      loader = () => import("../server/api/orders/[id]/attachments.js");
    } else if (!loader && (match = pathname.match(/^\/api\/orders\/([^/]+)$/))) {
      req.query.id = decodeURIComponent(match[1]);
      loader = () => import("../server/api/orders/[id].js");
    } else if (!loader && (match = pathname.match(/^\/api\/public\/technicians\/([^/]+)$/))) {
      req.query.id = decodeURIComponent(match[1]);
      loader = () => import("../server/api/public/technicians/[id].js");
    } else if (!loader && (match = pathname.match(/^\/api\/whatsapp\/conversations\/([^/]+)\/order$/))) {
      req.query.id = decodeURIComponent(match[1]);
      loader = () => import("../server/api/whatsapp/conversations/[id]/order.js");
    } else if (!loader && (match = pathname.match(/^\/api\/whatsapp\/conversations\/([^/]+)$/))) {
      req.query.id = decodeURIComponent(match[1]);
      loader = () => import("../server/api/whatsapp/conversations/[id].js");
    }

    if (!loader) return res.status(404).json({ error: "Ruta API no encontrada." });
    if (pathname !== "/api/whatsapp/webhook") await readJsonBody(req);
    const endpoint = await loader();
    if (typeof endpoint.default !== "function") throw new Error("El módulo de la ruta no exporta un controlador válido.");
    return await endpoint.default(req, res);
  } catch (error) {
    console.error("Refrigeración 360 API router:", error);
    if (res.headersSent) return;
    return res.status(error.status || 500).json({
      error: error.message || "Error interno del servidor.",
      code: error.code || error.cause?.code || undefined
    });
  }
}
