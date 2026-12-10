import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { isolatedTestDatabase } from "./test-database";

// Use only isolated runtime values, even if the build was made with another context.
Object.assign(process.env, {
  APP_ENV: "test", VERCEL_ENV: "", DATABASE_URL: isolatedTestDatabase(process.env.TEST_DATABASE_URL),
  PUBLIC_SUPABASE_URL: "https://project.example.invalid", PUBLIC_SUPABASE_ANON_KEY: "synthetic-smoke",
  APP_URL: "https://app.example.invalid", REVEAL_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
  GMAIL_USER: "", GMAIL_APP_PASSWORD: "", RESEND_WEBHOOK_SECRET: "", KAPSO_API_KEY: "", KAPSO_WEBHOOK_SECRET: ""
});
const entry = pathToFileURL(path.resolve(".vercel/output/functions/_render.func/dist/server/entry.mjs"));
const { default: app } = await import(entry.href) as { default: { fetch(request: Request): Promise<Response> } };
const events: Array<Record<string, unknown>> = [];
const originalConsole = { log: console.log, warn: console.warn, error: console.error };
for (const method of ["log", "warn", "error"] as const) console[method] = (line: unknown, ...rest: unknown[]) => {
  try {
    const event = JSON.parse(String(line));
    if (event.schemaVersion === 1) { events.push(event); return; }
  } catch { /* Forward non-application diagnostics. */ }
  originalConsole[method](line, ...rest);
};
const request = async (pathname: string, options?: RequestInit) => {
  const response = await app.fetch(new Request(`https://app.example.invalid${pathname}`, options));
  const requestId = response.headers.get("X-Request-Id");
  assert.ok(requestId, `Missing correlation header: ${pathname}`);
  const completed = events.filter((event) => event.requestId === requestId && event.event === "request.completed");
  assert.equal(completed.length, 1);
  assert.equal(completed[0].status, response.status);
  return response;
};
for (const pathname of ["/login", "/r"]) {
  const response = await request(pathname);
  assert.equal(response.status, 200, pathname);
  assert.match(response.headers.get("Content-Type") ?? "", /^text\/html\b/i);
  assert.equal(response.headers.get("Content-Disposition"), null);
  assert.match(response.headers.get("Cache-Control")!, /no-store/);
  assert.equal(response.headers.get("Referrer-Policy"), "no-referrer");
  assert.match(response.headers.get("Content-Security-Policy")!, /frame-ancestors 'none'/);
  const html = await response.text();
  if (pathname === "/login") assert.doesNotMatch(html, /Simular regalo/);
  if (pathname === "/login") assert.match(html, /data-animated="false"/);
  const meta = [...html.matchAll(/<meta\b[^>]+>/gi)].map(([tag]) => tag).find((tag) => /http-equiv="content-security-policy"/i.test(tag));
  const csp = response.headers.get("Content-Security-Policy") || (meta && /content="([^"]+)"/.exec(meta)?.[1]);
  assert.ok(csp, `CSP ausente en ${pathname}`);
  assert.match(csp, /style-src-attr[^;]*unsafe-inline/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
  for (const [, attributes, content] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\bsrc=|type="application\/(?:json|ld\+json)"/.test(attributes) || !content.trim()) continue;
    assert.ok(["sha256", "sha384", "sha512"].some((algorithm) => csp.includes(`${algorithm}-${createHash(algorithm).update(content).digest("base64")}`)), `Script inline sin hash permitido en ${pathname}`);
  }
}
for (const pathname of ["/inicio", "/sorteo", "/envios", "/ediciones", "/ediciones/nueva"]) {
  const redirected = await request(pathname);
  assert.equal(redirected.status, 302);
  assert.equal(redirected.headers.get("location"), pathname === "/ediciones/nueva" ? "/?crear-edicion=1" : "/");
  assert.equal(events.some(event => event.requestId === redirected.headers.get("X-Request-Id") && event.event === "auth.session.started"), false);
}
const protectedPage = await request("/");
assert.equal(protectedPage.status, 302);
assert.match(protectedPage.headers.get("location")!, /^\/login/);
for (const pathname of ["/simulacion/adulto", "/simulacion/bebe"]) {
  const redirected = await request(pathname);
  assert.equal(redirected.status, 302);
  const loginUrl = new URL(redirected.headers.get("location")!, "https://app.example.invalid");
  assert.equal(loginUrl.pathname, "/login");
  assert.equal(loginUrl.searchParams.get("next"), pathname);
}
const unauthorized = await request("/api/admin/editions", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "127.0.0.22" }, body: "{}" });
assert.equal(unauthorized.status, 401);
// Astro's built-in form-origin check precedes application middleware.
const nativeForeign = await app.fetch(new Request("https://app.example.invalid/api/auth/login", { method: "POST", headers: { Origin: "https://foreign.example.invalid" }, body: "{}" }));
assert.equal(nativeForeign.status, 403);
assert.equal(nativeForeign.headers.get("X-Request-Id"), null);
const foreign = await request("/api/auth/login", { method: "POST", headers: { Origin: "https://foreign.example.invalid", "Content-Type": "application/json" }, body: "{}" });
assert.equal(foreign.status, 403);
const oversized = await request("/api/reveal/open", { method: "POST", body: "x".repeat(4097) });
assert.equal(oversized.status, 413);
const invalid = await request("/api/reveal/resolve", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "127.0.0.22" }, body: JSON.stringify({ token: "invalid" }) });
assert.equal(invalid.status, 400);
for (let attempt = 0; attempt < 11; attempt++) {
  const limited = await request("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "127.0.0.99" }, body: "{}" });
  if (attempt === 10) { assert.equal(limited.status, 429); assert.ok(limited.headers.get("Retry-After")); }
}
const encryptionKey = process.env.REVEAL_TOKEN_ENCRYPTION_KEY;
try {
  process.env.REVEAL_TOKEN_ENCRYPTION_KEY = "";
  const unhealthy = await request("/api/health");
  assert.equal(unhealthy.status, 503);
  assert.match(unhealthy.headers.get("Cache-Control")!, /no-store/);
  const { errorId } = await unhealthy.json();
  assert.ok(events.some((event) => event.event === "health.failed" && event.errorId === errorId));
} finally { process.env.REVEAL_TOKEN_ENCRYPTION_KEY = encryptionKey; }
const { db } = await import("../src/db/client");
const { adminUsers } = await import("../src/db/schema");
const { eq } = await import("drizzle-orm");
const authUserId = crypto.randomUUID();
const [admin] = await db.insert(adminUsers).values({ email: "smoke-admin@example.invalid", name: "Synthetic", authUserId }).returning();
const originalFetch = globalThis.fetch;
try {
  let verifiedUserId = authUserId;
  globalThis.fetch = async (input) => {
    assert.match(String(input), /^https:\/\/project\.example\.invalid\/auth\/v1\/user/);
    return Response.json({ id: verifiedUserId, aud: "authenticated", email: "smoke-admin@example.invalid" });
  };
  function cookieFor(userId: string) {
    const accessToken = `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.${Buffer.alloc(32).toString("base64url")}`;
    const session = { access_token: accessToken, refresh_token: "synthetic-refresh", expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, token_type: "bearer", user: { id: userId, aud: "authenticated" } };
    return `sb-project-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`;
  }
  const cookie = cookieFor(authUserId);
  for (const pathname of ["/", "/familia", "/api/admin/editions"]) {
    const authorized = await request(pathname, { headers: { Cookie: cookie } });
    assert.equal(authorized.status, 200);
    const html = await authorized.text();
    if (pathname === "/" || pathname === "/familia") assert.match(html, /data-animated="false"/);
    if (pathname === "/") {
      assert.match(html, /href="\/simulacion\/adulto"[^>]*>Simular regalo<\/a>/);
      assert.match(html, /Simular regalo para bebé/);
    }
    const completed = events.find((event) => event.event === "request.completed" && event.requestId === authorized.headers.get("X-Request-Id"));
    assert.equal(completed?.adminId, admin.id);
    assert.equal(completed?.authUserId, authUserId);
  }
  for (const [pathname, emptyMessage] of [
    ["/simulacion/adulto", "Se necesitan al menos dos participantes adultos"],
    ["/simulacion/bebe", "Se necesitan participantes adultos y al menos un bebé"]
  ] as const) {
    const authorized = await request(pathname, { headers: { Cookie: cookie } });
    assert.equal(authorized.status, 200);
    assert.match(authorized.headers.get("Cache-Control")!, /no-store/);
    const html = await authorized.text();
    assert.match(html, /Esto es una simulación y no corresponde al sorteo real\./);
    assert.match(html, /Volver al inicio/);
    assert.match(html, new RegExp(emptyMessage));
    assert.doesNotMatch(html, /<header|<footer|Simular regalo/);
  }
  verifiedUserId = crypto.randomUUID();
  const forbidden = await request("/api/admin/editions", { headers: { Cookie: cookieFor(verifiedUserId) } });
  assert.equal(forbidden.status, 403);
  const denied = events.find((event) => event.event === "auth.access_denied" && event.requestId === forbidden.headers.get("X-Request-Id"));
  assert.equal(denied?.authUserId, verifiedUserId);
  assert.equal(denied?.adminId, undefined);
  for (const pathname of ["/simulacion/adulto", "/simulacion/bebe"]) {
    const forbiddenPage = await request(pathname, { headers: { Cookie: cookieFor(verifiedUserId) } });
    assert.equal(forbiddenPage.status, 403);
  }
} finally {
  globalThis.fetch = originalFetch;
  await db.delete(adminUsers).where(eq(adminUsers.id, admin.id));
  await db.$client.end();
}
assert.doesNotMatch(JSON.stringify(events), /smoke-admin@example\.invalid|synthetic-refresh|access_token|revealToken|Bearer/);
Object.assign(console, originalConsole);
console.log("Smoke SSR verificado: login, revelación, hashes CSP, privacidad, autorización, origen, cuerpo, límites, identidad y correlación JSON. Solo entorno sintético.");
