// S4-01E additions to the local Supabase stand-in (test-only, 127.0.0.1):
//  - admin generate_link + /auth/v1/verify: the sign-in link the server
//    registration and Yahoo flows return (implicit-flow tokens in the fragment);
//  - /oidc/<provider>/*: a synthetic Google / Microsoft / Yahoo OpenID provider
//    the app's server registration talks to (AUTH_OIDC_TEST_BASE);
//  - /auth/v1/authorize + PKCE token: native Supabase social sign-in, which
//    behaves like the account creation hook in enforce mode (an email with no
//    account is refused with "Registration required"; an existing verified
//    email signs in to that same account);
//  - the auth_user_id_by_email lookup.
// POST /__mock/oidc sets the identity the next provider sign-in returns.
import crypto from "node:crypto";

const HOOK_MESSAGE = "Registration required: please create your Vending Connector account from the sign-up page.";
const DEFAULT_IDENTITY = { sub: "synthetic-default", email: "e2e+social@example.test", email_verified: true, name: "Synthetic Social" };

const links = new Map(); // hashed_token -> user id (single use)
const codes = new Map(); // provider code -> { identity, nonce, clientId, provider }
const pkceCodes = new Map(); // native auth code -> user id
let nextIdentity = { ...DEFAULT_IDENTITY };

const b64url = (v) => Buffer.from(v).toString("base64url");
const unsignedJwt = (claims) => `${b64url(JSON.stringify({ alg: "none", typ: "JWT" }))}.${b64url(JSON.stringify(claims))}.`;

function redirect(res, location) {
  res.writeHead(303, { location, "cache-control": "no-store" });
  res.end();
}

function rawBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => resolve(raw));
  });
}

function findUser(db, email) {
  const e = String(email ?? "").trim().toLowerCase();
  return db().auth_users.find((u) => u.email === e) ?? null;
}

export function resetAuthFlows() {
  links.clear();
  codes.clear();
  pkceCodes.clear();
  nextIdentity = { ...DEFAULT_IDENTITY };
}

/** public.claim_crm_sync_lease: one holder per account until the lease ends or is released. */
function claimLease(db, body) {
  const state = db();
  state.crm_sync_leases = state.crm_sync_leases ?? [];
  const now = Date.now();
  const row = state.crm_sync_leases.find((l) => l.user_id === body.p_user_id);
  if (row && Date.parse(row.claimed_until) >= now) return false;
  const until = new Date(now + Number(body.p_seconds ?? 60) * 1000).toISOString();
  if (row) row.claimed_until = until;
  else state.crm_sync_leases.push({ user_id: body.p_user_id, claimed_until: until });
  return true;
}

export function lookupRpc(db, fn, body) {
  if (fn === "claim_crm_sync_lease") return claimLease(db, body);
  if (fn !== "auth_user_id_by_email") return undefined;
  return findUser(db, body.p_email)?.id ?? null;
}

function makeGenerateLink(db, h) {
  return async (req, res) => {
    const body = await h.readBody(req);
    const u = findUser(db, body.email);
    // Real Auth would try to create the user here; the hook refuses it.
    if (!u) return h.send(res, 422, { code: "hook_error", msg: HOOK_MESSAGE });
    const token = crypto.randomBytes(16).toString("hex");
    links.set(token, u.id);
    // Shaped like Auth's admin API: link fields at the top level (supabase-js builds `properties`).
    return h.send(res, 200, { ...h.publicUser(u), action_link: "", email_otp: "", hashed_token: token, verification_type: body.type ?? "magiclink", redirect_to: "" });
  };
}

function makeVerify(db, h) {
  return (_req, res, url) => {
    const target = url.searchParams.get("redirect_to") ?? "";
    const id = links.get(url.searchParams.get("token") ?? "");
    links.delete(url.searchParams.get("token") ?? "");
    const u = id && db().auth_users.find((x) => x.id === id);
    if (!u) return redirect(res, `${target}#error=access_denied&error_description=${encodeURIComponent("Email link is invalid or has expired")}`);
    u.email_confirmed_at = u.email_confirmed_at ?? new Date().toISOString();
    const s = h.session(u);
    const frag = new URLSearchParams({ access_token: s.access_token, refresh_token: s.refresh_token, expires_in: "3600", expires_at: String(s.expires_at), token_type: "bearer", type: "magiclink" });
    return redirect(res, `${target}#${frag.toString()}`);
  };
}

// ---------------- synthetic OpenID provider ----------------
function providerAuthorize(provider, url, res) {
  const back = new URL(url.searchParams.get("redirect_uri"));
  back.searchParams.set("state", url.searchParams.get("state") ?? "");
  if (nextIdentity.cancel) {
    back.searchParams.set("error", "access_denied");
    return redirect(res, back.toString());
  }
  const code = crypto.randomBytes(12).toString("hex");
  codes.set(code, { identity: { ...nextIdentity }, nonce: url.searchParams.get("nonce"), clientId: url.searchParams.get("client_id"), provider });
  back.searchParams.set("code", code);
  return redirect(res, back.toString());
}

function idTokenFor(base, issued) {
  const now = Math.floor(Date.now() / 1000);
  const { cancel: _cancel, ...identity } = issued.identity;
  return unsignedJwt({ iss: `${base}/oidc/${issued.provider}`, aud: issued.clientId, iat: now, exp: now + 300, nonce: issued.nonce, ...identity });
}

function makeProvider(base, h) {
  return async (req, res, url) => {
    const [, , provider, step] = url.pathname.split("/");
    if (step === "authorize") return providerAuthorize(provider, url, res);
    if (step === "userinfo") return h.send(res, 200, { ...nextIdentity });
    const form = new URLSearchParams(await rawBody(req));
    const issued = codes.get(form.get("code") ?? "");
    codes.delete(form.get("code") ?? "");
    if (!issued) return h.send(res, 400, { error: "invalid_grant" });
    return h.send(res, 200, { access_token: crypto.randomBytes(12).toString("hex"), token_type: "Bearer", expires_in: 300, id_token: idTokenFor(base, issued) });
  };
}

// ---------------- native Supabase social sign-in ----------------
function makeNativeAuthorize(db) {
  return (_req, res, url) => {
    const target = new URL(url.searchParams.get("redirect_to") ?? "http://127.0.0.1:3100/auth/callback");
    if (nextIdentity.cancel) {
      target.searchParams.set("error", "access_denied");
      return redirect(res, target.toString());
    }
    const u = nextIdentity.email_verified ? findUser(db, nextIdentity.email) : null;
    if (!u) {
      target.searchParams.set("error", "access_denied");
      target.searchParams.set("error_code", "hook_error");
      target.searchParams.set("error_description", HOOK_MESSAGE);
      return redirect(res, target.toString());
    }
    const code = crypto.randomUUID();
    pkceCodes.set(code, u.id);
    target.searchParams.set("code", code);
    return redirect(res, target.toString());
  };
}

/** grant_type=pkce: the browser exchanges the native sign-in code. */
export function pkceGrant(db, h, res, body) {
  const id = pkceCodes.get(body.auth_code ?? "");
  pkceCodes.delete(body.auth_code ?? "");
  const u = id && db().auth_users.find((x) => x.id === id);
  return u ? h.send(res, 200, h.session(u)) : h.send(res, 400, { error: "invalid_grant", msg: "invalid flow state" });
}

export function authFlowRoutes(db, h, base) {
  return {
    "POST /auth/v1/admin/generate_link": makeGenerateLink(db, h),
    "GET /auth/v1/verify": makeVerify(db, h),
    "GET /auth/v1/authorize": makeNativeAuthorize(db),
    "POST /__mock/oidc": async (req, res) => {
      nextIdentity = { ...DEFAULT_IDENTITY, ...(await h.readBody(req)) };
      return h.send(res, 200, { ok: true });
    },
    provider: makeProvider(base, h),
  };
}
