import test from "node:test";
import assert from "node:assert/strict";

const base = (process.env.TEST_API_BASE_URL || "").replace(/\/+$/, "");
const username = process.env.TEST_API_USERNAME;
const password = process.env.TEST_API_PASSWORD;

test("staging API authentication: login, session, logout and rejection", {
  skip: !base && !username && !password ? "Configura TEST_API_BASE_URL, TEST_API_USERNAME y TEST_API_PASSWORD para ejecutar contra staging." : false,
  timeout: 30_000
}, async () => {
  assert.ok(base, "Falta TEST_API_BASE_URL");
  assert.ok(username, "Falta TEST_API_USERNAME");
  assert.ok(password, "Falta TEST_API_PASSWORD");
  assert.match(base, /^https:\/\//, "La API de pruebas debe usar HTTPS");

  const login = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
    redirect: "manual"
  });
  assert.equal(login.status, 200, "El inicio de sesión de staging debe responder 200");
  const loginBody = await login.json();
  assert.ok(loginBody.user?.id, "La API debe devolver un usuario autenticado");
  assert.ok(loginBody.user?.role, "La respuesta debe incluir el rol");
  const cookieHeader = login.headers.get("set-cookie") || "";
  const cookie = cookieHeader.split(";")[0];
  assert.match(cookie, /^r360_session=.+/, "La API debe emitir la cookie de sesión HttpOnly");

  const me = await fetch(base + "/api/auth/me", {
    headers: { cookie },
    redirect: "manual"
  });
  assert.equal(me.status, 200, "La sesión debe autenticar GET /api/auth/me");
  const meBody = await me.json();
  assert.equal(String(meBody.user?.id), String(loginBody.user.id));

  const logout = await fetch(base + "/api/auth/logout", {
    method: "POST",
    headers: { cookie },
    redirect: "manual"
  });
  assert.equal(logout.status, 200, "El cierre de sesión debe responder 200");
  assert.match(logout.headers.get("set-cookie") || "", /Max-Age=0/, "Logout debe invalidar la cookie del navegador");

  const rejected = await fetch(base + "/api/auth/me", {
    headers: { cookie: "r360_session=invalid-session" },
    redirect: "manual"
  });
  assert.equal(rejected.status, 401, "Una sesión inválida debe ser rechazada");
});
