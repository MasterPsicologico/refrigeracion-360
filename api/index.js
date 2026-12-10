import authLogin from "../server/api/auth/login.js";
import authLogout from "../server/api/auth/logout.js";
import authMe from "../server/api/auth/me.js";
import authRegister from "../server/api/auth/register-owner.js";
import health from "../server/api/health.js";
import orderById from "../server/api/orders/[id].js";
import orderAttachments from "../server/api/orders/[id]/attachments.js";
import orders from "../server/api/orders/index.js";
import publicAttachments from "../server/api/public/attachments.js";
import publicRequest from "../server/api/public/request.js";
import publicReview from "../server/api/public/review.js";
import publicTechnician from "../server/api/public/technicians/[id].js";
import publicTrack from "../server/api/public/track.js";
import technicians from "../server/api/technicians/index.js";
import technicianRecommendations from "../server/api/technicians/recommendations.js";
import users from "../server/api/users/index.js";
import waConversations from "../server/api/whatsapp/conversations.js";
import waConversation from "../server/api/whatsapp/conversations/[id].js";
import waConversationOrder from "../server/api/whatsapp/conversations/[id]/order.js";
import waInteractive from "../server/api/whatsapp/interactive-send.js";
import waSend from "../server/api/whatsapp/send.js";
import waTemplate from "../server/api/whatsapp/template-send.js";
import waWebhook from "../server/api/whatsapp/webhook.js";

export const config = { api: { bodyParser: false } };

const routes = [
  ["/api/auth/login", authLogin],
  ["/api/auth/logout", authLogout],
  ["/api/auth/me", authMe],
  ["/api/auth/register-owner", authRegister],
  ["/api/health", health],
  ["/api/orders", orders],
  ["/api/public/attachments", publicAttachments],
  ["/api/public/request", publicRequest],
  ["/api/public/review", publicReview],
  ["/api/public/track", publicTrack],
  ["/api/technicians", technicians],
  ["/api/technicians/recommendations", technicianRecommendations],
  ["/api/users", users],
  ["/api/whatsapp/conversations", waConversations],
  ["/api/whatsapp/interactive-send", waInteractive],
  ["/api/whatsapp/send", waSend],
  ["/api/whatsapp/template-send", waTemplate],
  ["/api/whatsapp/webhook", waWebhook]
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

    let route = routes.find(([path]) => path === pathname)?.[1];
    let match;

    if (!route && (match = pathname.match(/^\/api\/orders\/([^/]+)\/attachments$/))) {
      req.query.id = decodeURIComponent(match[1]);
      route = orderAttachments;
    } else if (!route && (match = pathname.match(/^\/api\/orders\/([^/]+)$/))) {
      req.query.id = decodeURIComponent(match[1]);
      route = orderById;
    } else if (!route && (match = pathname.match(/^\/api\/public\/technicians\/([^/]+)$/))) {
      req.query.id = decodeURIComponent(match[1]);
      route = publicTechnician;
    } else if (!route && (match = pathname.match(/^\/api\/whatsapp\/conversations\/([^/]+)\/order$/))) {
      req.query.id = decodeURIComponent(match[1]);
      route = waConversationOrder;
    } else if (!route && (match = pathname.match(/^\/api\/whatsapp\/conversations\/([^/]+)$/))) {
      req.query.id = decodeURIComponent(match[1]);
      route = waConversation;
    }

    if (!route) return res.status(404).json({ error: "Ruta API no encontrada." });
    if (route !== waWebhook) await readJsonBody(req);
    return await route(req, res);
  } catch (error) {
    console.error("Refrigeración 360 API router:", error);
    if (res.headersSent) return;
    return res.status(error.status || 500).json({ error: error.message || "Error interno del servidor." });
  }
}
