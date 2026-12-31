// Local, in-memory stand-in for the Supabase HTTP APIs (auth, PostgREST,
// storage) so the real Next.js app can be driven end-to-end with synthetic
// personas. Nothing here talks to the internet. Started by playwright.config.
//
//   node e2e/mock-backend/server.mjs            (port from MOCK_SUPABASE_PORT, default 54399)
//
// Test-only control endpoints under /__mock/ (reset, outbox, state).
import http from "node:http";
import crypto from "node:crypto";
import { selectRows, applyUpdate, applyDelete, applyInsert } from "./postgrest.mjs";
import { seed, PASSWORD } from "../fixtures/personas.mjs";
import { authFlowRoutes, lookupRpc, pkceGrant, resetAuthFlows } from "./authFlows.mjs";

const PORT = Number(process.env.MOCK_SUPABASE_PORT ?? 54399);
export const JWT_SECRET = "e2e-local-only-secret";
export const SERVICE_KEY = "e2e-service-role-key";

let db = seed();
let outbox = [];
// S4-01E: tables whose writes fail (CRM failure and recovery scenarios).
const failingWrites = new Set();

function b64url(input) {
  return Buffer.from(input).toString("base64url");
}

function sign(payload) {
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", JWT_SECRET).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}

function verify(token) {
  const [head, body, sig] = (token ?? "").split(".");
  if (!sig) return null;
  const expect = crypto.createHmac("sha256", JWT_SECRET).update(`${head}.${body}`).digest("base64url");
  if (expect !== sig) return null;
  const claims = JSON.parse(Buffer.from(body, "base64url").toString());
  return claims.exp * 1000 > Date.now() ? claims : null;
}

function publicUser(u) {
  return {
    id: u.id, aud: "authenticated", role: "authenticated", email: u.email,
    email_confirmed_at: u.email_confirmed_at, phone: "",
    app_metadata: { provider: "email", ...(u.app_metadata ?? {}) },
    user_metadata: u.user_metadata ?? {}, created_at: u.created_at, updated_at: u.created_at,
  };
}

function session(u) {
  const now = Math.floor(Date.now() / 1000);
  const access = sign({ sub: u.id, email: u.email, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600 });
  return { access_token: access, token_type: "bearer", expires_in: 3600, expires_at: now + 3600,
    refresh_token: `r-${u.id}`, user: publicUser(u) };
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "content-type": "application/json", ...cors(), ...headers });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

function cors() {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS,HEAD",
    "access-control-expose-headers": "content-range",
  };
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); }
    });
  });
}

function bearerClaims(req) {
  const token = (req.headers.authorization ?? "").replace(/^Bearer /i, "");
  return verify(token);
}

// ---------------- auth ----------------
function passwordGrant(res, body) {
  const u = db.auth_users.find((x) => x.email === String(body.email ?? "").toLowerCase());
  if (!u || body.password !== PASSWORD) {
    return send(res, 400, { error: "invalid_grant", error_description: "Invalid login credentials", code: "invalid_credentials", msg: "Invalid login credentials" });
  }
  return send(res, 200, session(u));
}

function refreshGrant(res, body) {
  const u = db.auth_users.find((x) => `r-${x.id}` === body.refresh_token);
  return u ? send(res, 200, session(u)) : send(res, 400, { error: "invalid_grant", msg: "Invalid Refresh Token" });
}

function signup(res, body) {
  const email = String(body.email ?? "").toLowerCase();
  if (db.auth_users.some((x) => x.email === email)) return send(res, 422, { code: "user_already_exists", msg: "User already registered" });
  const meta = body.data ?? {};
  const u = { id: crypto.randomUUID(), email, created_at: new Date().toISOString(), email_confirmed_at: null, user_metadata: meta };
  db.auth_users.push(u);
  db.profiles.push({ id: u.id, email, full_name: meta.full_name ?? "", phone: meta.phone ?? "", role: clampRole(meta.role), email_verified: false });
  outbox.push({ kind: "confirm_signup", to: email });
  return send(res, 200, publicUser(u));
}

// mirrors the database guard (M1): signup metadata can only request self-service roles
function clampRole(role) {
  return ["operator", "locator", "location_manager", "requestor", "customer"].includes(role) ? role : "operator";
}

function adminCreateUser(res, body) {
  const email = String(body.email ?? "").toLowerCase();
  if (db.auth_users.some((x) => x.email === email)) return send(res, 422, { code: "email_exists", msg: "A user with this email address has already been registered" });
  const confirmed = body.email_confirm ? new Date().toISOString() : null;
  const u = { id: crypto.randomUUID(), email, created_at: new Date().toISOString(), email_confirmed_at: confirmed, user_metadata: body.user_metadata ?? {}, app_metadata: body.app_metadata ?? {} };
  db.auth_users.push(u);
  return send(res, 200, publicUser(u));
}

function adminUser(req, res, url) {
  const id = url.pathname.split("/").pop();
  const u = db.auth_users.find((x) => x.id === id);
  if (!u) return send(res, 404, { msg: "User not found" });
  if (req.method === "GET") return send(res, 200, publicUser(u));
  if (req.method === "DELETE") {
    db.auth_users = db.auth_users.filter((x) => x.id !== id);
    return send(res, 200, {});
  }
  return readBody(req).then((body) => {
    // Like Auth: app_metadata updates are merged, null removes a key.
    if (body.app_metadata) u.app_metadata = Object.fromEntries(Object.entries({ ...(u.app_metadata ?? {}), ...body.app_metadata }).filter(([, v]) => v !== null));
    if (body.user_metadata) u.user_metadata = body.user_metadata;
    if (body.email_confirm) u.email_confirmed_at = new Date().toISOString();
    return send(res, 200, publicUser(u));
  });
}

// Captured instead of sent: the app's email provider points here in tests.
async function resendEmail(req, res) {
  const body = await readBody(req);
  const to = Array.isArray(body.to) ? body.to : [body.to];
  for (const addr of to) outbox.push({ kind: "email", to: String(addr).toLowerCase(), subject: body.subject ?? "", html: body.html ?? "" });
  return send(res, 200, { id: crypto.randomUUID() });
}

const AUTH_ROUTES = {
  "GET /auth/v1/admin/users": (_req, res) => send(res, 200, { users: db.auth_users.map(publicUser), aud: "authenticated" }),
  "POST /auth/v1/admin/users": async (req, res) => adminCreateUser(res, await readBody(req)),
  "POST /auth/v1/token": async (req, res, url) => {
    const body = await readBody(req);
    const grant = url.searchParams.get("grant_type");
    if (grant === "pkce") return pkceGrant(() => db, HELPERS, res, body);
    return grant === "refresh_token" ? refreshGrant(res, body) : passwordGrant(res, body);
  },
  "GET /auth/v1/user": (req, res) => {
    const claims = bearerClaims(req);
    const u = claims && db.auth_users.find((x) => x.id === claims.sub);
    return u ? send(res, 200, publicUser(u)) : send(res, 401, { code: "bad_jwt", msg: "invalid JWT" });
  },
  "POST /auth/v1/signup": async (req, res) => signup(res, await readBody(req)),
  "POST /auth/v1/recover": async (req, res) => {
    const body = await readBody(req);
    outbox.push({ kind: "recovery", to: String(body.email ?? "").toLowerCase() });
    return send(res, 200, {});
  },
  "POST /auth/v1/logout": (_req, res) => send(res, 204),
  "PUT /auth/v1/user": async (req, res) => {
    const claims = bearerClaims(req);
    const u = claims && db.auth_users.find((x) => x.id === claims.sub);
    return u ? send(res, 200, publicUser(u)) : send(res, 401, { msg: "invalid JWT" });
  },
};

// ---------------- PostgREST ----------------
function wantsSingle(req) {
  return String(req.headers.accept ?? "").includes("vnd.pgrst.object");
}

function restGet(req, res, name, url) {
  const { total, rows } = selectRows(db[name] ?? [], url.searchParams);
  const range = { "content-range": `0-${Math.max(rows.length - 1, 0)}/${total}` };
  if (req.method === "HEAD") return send(res, 200, undefined, range);
  if (!wantsSingle(req)) return send(res, 200, rows, range);
  if (rows.length !== 1) return send(res, 406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: `The result contains ${rows.length} rows` });
  return send(res, 200, rows[0], range);
}

function respondWrite(req, res, rows) {
  const prefer = String(req.headers.prefer ?? "");
  if (!prefer.includes("return=representation")) return send(res, 201, undefined);
  return send(res, 201, wantsSingle(req) ? rows[0] ?? null : rows);
}

// Column defaults the migrations declare and the app relies on (S4-01E tables).
const COLUMN_DEFAULTS = {
  pending_registrations: () => ({ status: "pending", attempts: 0, user_id: null, role: "operator" }),
  auth_creation_grants: () => ({ consumed_at: null, expires_at: new Date(Date.now() + 600_000).toISOString() }),
};

function insertRows(req, name, url, body) {
  const conflict = url.searchParams.get("on_conflict");
  const isUpsert = String(req.headers.prefer ?? "").includes("resolution=merge-duplicates");
  const defaults = COLUMN_DEFAULTS[name]?.() ?? {};
  const rows = (Array.isArray(body) ? body : [body]).map((r) => (isUpsert ? r : { ...defaults, ...r }));
  return applyInsert(db[name], rows, isUpsert ? (conflict ?? "id").split(",") : null);
}

async function restWrite(req, res, name, url) {
  const body = await readBody(req);
  if (failingWrites.has(name)) return send(res, 503, { code: "57014", message: "mock: writes to this table are failing" });
  db[name] = db[name] ?? [];
  if (req.method === "PATCH") return respondWrite(req, res, applyUpdate(db[name], url.searchParams, body));
  if (req.method === "DELETE") return respondWrite(req, res, applyDelete(db, name, url.searchParams));
  return respondWrite(req, res, insertRows(req, name, url, body));
}

async function rpc(req, res, fn) {
  const body = await readBody(req);
  db.rpc_calls.push({ fn, body });
  return send(res, 200, lookupRpc(() => db, fn, body) ?? null);
}

// ---------------- storage ----------------
function signUrl(res, url) {
  const m = url.pathname.match(/^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/) ?? [];
  db.signed_urls.push(m[2] ?? url.pathname);
  return send(res, 200, { signedURL: `/storage/v1/object/sign/${m[1]}/${m[2]}?token=e2e` });
}

function storage(req, res, url) {
  if (url.pathname.includes("/object/sign/") && req.method === "POST") return signUrl(res, url);
  if (req.method === "POST" || req.method === "PUT") return send(res, 200, { Key: url.pathname, Id: crypto.randomUUID() });
  res.writeHead(200, { "content-type": "application/pdf", ...cors() });
  return res.end("%PDF-1.4 synthetic");
}

// ---------------- test control ----------------
function control(_req, res, url) {
  if (url.pathname === "/__mock/reset") { db = seed(); outbox = []; failingWrites.clear(); resetAuthFlows(); return send(res, 200, { ok: true }); }
  if (url.pathname === "/__mock/fail") {
    const table = url.searchParams.get("table") ?? "";
    if (url.searchParams.get("on") === "1") failingWrites.add(table);
    else failingWrites.delete(table);
    return send(res, 200, { failing: [...failingWrites] });
  }
  if (url.pathname === "/__mock/outbox") return send(res, 200, outbox);
  const table = url.pathname.replace("/__mock/state/", "");
  return send(res, 200, db[table] ?? []);
}

function rest(req, res, url) {
  const rpcMatch = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
  if (rpcMatch) return rpc(req, res, rpcMatch[1]);
  const table = url.pathname.match(/^\/rest\/v1\/(\w+)$/);
  if (!table) return send(res, 404, { message: `mock: no route for ${req.method} ${url.pathname}` });
  return req.method === "GET" || req.method === "HEAD" ? restGet(req, res, table[1], url) : restWrite(req, res, table[1], url);
}

const HELPERS = { send, readBody, session, publicUser };
const FLOWS = authFlowRoutes(() => db, HELPERS, `http://127.0.0.1:${PORT}`);

/** Exact auth routes, the S4-01E flows and the synthetic OpenID provider. */
function authHandler(req, url) {
  const key = `${req.method} ${url.pathname}`;
  if (AUTH_ROUTES[key] ?? FLOWS[key]) return AUTH_ROUTES[key] ?? FLOWS[key];
  return url.pathname.startsWith("/oidc/") ? FLOWS.provider : null;
}

async function route(req, res) {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (req.method === "OPTIONS") return send(res, 204);
  const auth = authHandler(req, url);
  if (auth) return auth(req, res, url);
  if (url.pathname.startsWith("/__mock/")) return control(req, res, url);
  if (url.pathname === "/resend/emails" && req.method === "POST") return resendEmail(req, res);
  if (/^\/auth\/v1\/admin\/users\/[\w-]+$/.test(url.pathname)) return adminUser(req, res, url);
  if (url.pathname.startsWith("/storage/v1/")) return storage(req, res, url);
  return rest(req, res, url);
}

http.createServer((req, res) => {
  route(req, res).catch((err) => send(res, 500, { message: String(err) }));
}).listen(PORT, "127.0.0.1", () => {
  console.warn(`[mock-supabase] listening on http://127.0.0.1:${PORT}`);
});
