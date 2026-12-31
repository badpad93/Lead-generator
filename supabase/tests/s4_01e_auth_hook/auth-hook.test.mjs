// S4-01E: drive the REAL Supabase Auth server (GoTrue) with the Before User
// Created hook enabled, against a throwaway local Postgres. Synthetic data only.
// Started by run.sh, which sets the variant:
//   VARIANT=hook            hook on, signups on (the planned production setting)
//   VARIANT=signups-off     hook on AND "Allow new users to sign up" off
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const AUTH = process.env.AUTH_URL ?? "http://127.0.0.1:9999";
const OIDC = process.env.OIDC_URL ?? "http://127.0.0.1:9998";
const APP = "http://127.0.0.1:3100";
const SECRET = process.env.JWT_SECRET;
const VARIANT = process.env.VARIANT ?? "hook";
const PG = ["-h", "127.0.0.1", "-p", process.env.PGPORT ?? "54329", "-U", "postgres", "-d", process.env.PGDATABASE ?? "postgres", "-tAc"];
const PASSWORD = "Synthetic-Local-Only-1!";
const results = [];

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function jwt(role) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ role, iss: "supabase-local", iat: now, exp: now + 3600 })}`;
  return `${body}.${crypto.createHmac("sha256", SECRET).update(body).digest("base64url")}`;
}
const ANON = jwt("anon");
const SERVICE = jwt("service_role");
const sql = (q) => execFileSync("psql", [...PG, q]).toString().trim();
const userCount = (email) => Number(sql(`select count(*) from auth.users where lower(email) = lower('${email}')`));
const grant = (email, extra = "") => sql(`insert into public.auth_creation_grants (email, purpose${extra ? ", expires_at" : ""}) values ('${email}', 'registration'${extra ? `, ${extra}` : ""}) returning id`);
const setMode = (mode) => sql(`update public.auth_registration_settings set mode = '${mode}', updated_at = now()`);
const events = (decision) => Number(sql(`select count(*) from public.auth_creation_events where decision = '${decision}'`));

async function call(path, { method = "GET", body, key = ANON } = {}) {
  const res = await fetch(`${AUTH}${path}`, {
    method,
    redirect: "manual",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data, location: res.headers.get("location") };
}

const adminCreate = (email) => call("/admin/users", { method: "POST", key: SERVICE, body: { email, password: PASSWORD, email_confirm: true } });

function fragment(location) {
  const url = new URL(location);
  const params = new URLSearchParams(url.hash.slice(1) || url.search.slice(1));
  return Object.fromEntries(params);
}

/** Native social sign-in through GoTrue's own /authorize → provider → /callback. */
async function nativeSocial(identity) {
  await fetch(`${OIDC}/__next`, { method: "POST", body: JSON.stringify(identity) });
  let step = await call(`/authorize?provider=keycloak&redirect_to=${encodeURIComponent(`${APP}/auth/callback`)}`);
  for (let hop = 0; hop < 4 && step.location && !step.location.startsWith(APP); hop++) {
    const res = await fetch(step.location, { redirect: "manual" });
    step = { status: res.status, location: res.headers.get("location") };
  }
  assert.ok(step.location?.startsWith(APP), `social flow did not return to the app: ${step.status} ${step.location}`);
  const out = fragment(step.location);
  if (!out.access_token) return { error: out.error, description: out.error_description ?? "" };
  const me = await call("/user", { key: out.access_token });
  return { userId: me.data.id, identities: (me.data.identities ?? []).map((i) => i.provider) };
}

async function check(name, fn) {
  try {
    const note = await fn();
    results.push({ name, ok: true, note: note ?? "" });
  } catch (e) {
    results.push({ name, ok: false, note: e.message.split("\n")[0] });
  }
}

const denied = (r) => r.status >= 400 && /registration required/i.test(JSON.stringify(r.data));

async function hookVariant() {
  setMode("enforce");
  let existingId = null;

  await check("A1 public email sign-up without a grant is refused", async () => {
    const r = await call("/signup", { method: "POST", body: { email: "a1@example.test", password: PASSWORD } });
    assert.ok(denied(r), `status ${r.status} ${JSON.stringify(r.data)}`);
    assert.equal(userCount("a1@example.test"), 0);
    return `HTTP ${r.status}`;
  });

  await check("A2 server-side creation (service-role admin API) still works", async () => {
    const before = events("allowed") + events("denied");
    const r = await adminCreate("a2@example.test");
    assert.equal(r.status, 200, JSON.stringify(r.data));
    existingId = r.data.id;
    assert.equal(sql("select public.auth_user_id_by_email('A2@Example.test')"), existingId);
    const after = events("allowed") + events("denied");
    return after === before
      ? "hook not invoked for the admin API (GoTrue v2.186.0): server code is the gate for these calls"
      : "hook invoked for the admin API";
  });

  await check("A3 public sign-up WITH a server grant is allowed and consumes the grant", async () => {
    grant("a3@example.test");
    const r = await call("/signup", { method: "POST", body: { email: "a3@example.test", password: PASSWORD } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(userCount("a3@example.test"), 1);
    assert.equal(sql("select count(*) from public.auth_creation_grants where email='a3@example.test' and consumed_at is null"), "0");
  });

  await check("A4 an expired grant is refused", async () => {
    grant("a4@example.test", "now() - interval '1 second'");
    const r = await call("/signup", { method: "POST", body: { email: "a4@example.test", password: PASSWORD } });
    assert.ok(denied(r), `status ${r.status}`);
    assert.equal(userCount("a4@example.test"), 0);
  });

  await check("A5 a grant works once", async () => {
    grant("a5@example.test");
    assert.equal((await call("/signup", { method: "POST", body: { email: "a5@example.test", password: PASSWORD } })).status, 200);
    sql("delete from auth.users where email = 'a5@example.test'");
    const again = await call("/signup", { method: "POST", body: { email: "a5@example.test", password: PASSWORD } });
    assert.ok(denied(again), `status ${again.status}`);
    assert.equal(userCount("a5@example.test"), 0);
  });

  await check("A6 anonymous sign-in is refused", async () => {
    const before = Number(sql("select count(*) from auth.users where is_anonymous"));
    const r = await call("/signup", { method: "POST", body: {} });
    assert.ok(r.status >= 400, `status ${r.status} ${JSON.stringify(r.data)}`);
    assert.equal(Number(sql("select count(*) from auth.users where is_anonymous")), before);
    return `HTTP ${r.status}`;
  });

  await check("A7 email one-time-code sign-up cannot create an account", async () => {
    const r = await call("/otp", { method: "POST", body: { email: "a7@example.test", create_user: true } });
    assert.equal(userCount("a7@example.test"), 0, `status ${r.status}`);
    return `HTTP ${r.status}`;
  });

  await check("A8 admin magic link for an unknown email cannot create an account", async () => {
    const r = await call("/admin/generate_link", { method: "POST", key: SERVICE, body: { type: "magiclink", email: "a8@example.test" } });
    assert.equal(userCount("a8@example.test"), 0, `status ${r.status}`);
    return `HTTP ${r.status}`;
  });

  await check("A9 admin invitation without a grant cannot create an account", async () => {
    const r = await call("/invite", { method: "POST", key: SERVICE, body: { email: "a9@example.test" } });
    assert.equal(userCount("a9@example.test"), 0, `status ${r.status}`);
    return `HTTP ${r.status}`;
  });

  await check("A10 magic link for an EXISTING account still signs in (server session path)", async () => {
    const link = await call("/admin/generate_link", { method: "POST", key: SERVICE, body: { type: "magiclink", email: "a2@example.test" } });
    assert.equal(link.status, 200, JSON.stringify(link.data));
    const verify = await call(`/verify?token=${link.data.hashed_token}&type=magiclink&redirect_to=${encodeURIComponent(`${APP}/auth/callback`)}`);
    const out = fragment(verify.location);
    assert.ok(out.access_token, `no session: ${verify.location}`);
    const me = await call("/user", { key: out.access_token });
    assert.equal(me.data.id, existingId);
  });

  await check("A11 first-time native social sign-in cannot create an account", async () => {
    const r = await nativeSocial({ sub: "kc-new-1", email: "social-new@example.test", email_verified: true, name: "New Person" });
    assert.ok(r.error, `an account was created: ${JSON.stringify(r)}`);
    assert.match(r.description, /registration required/i);
    assert.equal(userCount("social-new@example.test"), 0);
    return `${r.error}: "${r.description.slice(0, 40)}…"`;
  });

  const allowedBefore = events("allowed");
  await check("A12 native social sign-in with a VERIFIED email links to the existing account", async () => {
    const r = await nativeSocial({ sub: "kc-sub-a2", email: "a2@example.test", email_verified: true, name: "Provider Name" });
    assert.equal(r.userId, existingId, JSON.stringify(r));
    assert.ok(r.identities.includes("keycloak"), JSON.stringify(r.identities));
    assert.equal(events("allowed"), allowedBefore, "linking must not go through account creation");
    assert.equal(userCount("a2@example.test"), 1);
    return `same user, identities: ${r.identities.join(", ")}`;
  });

  await check("A13 the next native social sign-in resolves to the same account", async () => {
    const r = await nativeSocial({ sub: "kc-sub-a2", email: "a2@example.test", email_verified: true, name: "Provider Name" });
    assert.equal(r.userId, existingId, JSON.stringify(r));
  });

  await check("A14 an UNVERIFIED provider email is never linked to the existing account", async () => {
    const r = await nativeSocial({ sub: "kc-sub-attacker", email: "a2@example.test", email_verified: false, name: "Someone Else" });
    assert.notEqual(r.userId, existingId, "unverified email was linked to the existing account");
    assert.equal(userCount("a2@example.test"), 1, "a second account with the same email was created");
    return r.error ? `refused: ${r.error}` : `separate user ${String(r.userId).slice(0, 8)}…`;
  });

  await check("A15 provider sign-in rewrites user_metadata names (so the app must read names from profiles)", async () => {
    const meta = sql(`select coalesce(raw_user_meta_data->>'full_name', '') from auth.users where id = '${existingId}'`);
    assert.equal(meta, "Provider Name", "expected GoTrue to copy the provider name into user_metadata");
    return "observed: user_metadata.full_name = provider name; profiles are the source of truth";
  });

  await check("A16a social sign-in for an UNCONFIRMED email/password account never creates a duplicate", async () => {
    const created = await call("/admin/users", { method: "POST", key: SERVICE, body: { email: "unconfirmed@example.test", password: PASSWORD, email_confirm: false } });
    assert.equal(created.status, 200, JSON.stringify(created.data));
    const r = await nativeSocial({ sub: "kc-unconfirmed", email: "unconfirmed@example.test", email_verified: true, name: "Verified Owner" });
    assert.equal(userCount("unconfirmed@example.test"), 1, "duplicate account created");
    if (r.userId !== created.data.id) return `not linked (${r.error ?? "other user"})`;
    const state = sql("select coalesce(encrypted_password, '') = '' from auth.users where email = 'unconfirmed@example.test'");
    const providers = sql("select string_agg(provider, ',' order by provider) from auth.identities i join auth.users u on u.id = i.user_id where u.email = 'unconfirmed@example.test'");
    assert.equal(state, "t", "the pre-registered password must be removed");
    assert.equal(providers, "keycloak", "the unverified email identity must be removed");
    return "linked; GoTrue removed the pre-registered password and email identity (pre-takeover protection)";
  });

  await check("A16 observe mode records but does not block (safe rollout)", async () => {
    setMode("observe");
    const before = events("would_deny");
    const r = await nativeSocial({ sub: "kc-observe", email: "observe@example.test", email_verified: true, name: "Observed" });
    assert.ok(r.userId, JSON.stringify(r));
    assert.equal(events("would_deny"), before + 1);
    sql("delete from auth.users where email = 'observe@example.test'");
    setMode("enforce");
  });

  await check("A17 denied decisions are recorded without personal data", async () => {
    const n = events("denied");
    const leaked = sql("select count(*) from public.auth_creation_events where provider like '%@%'");
    assert.equal(leaked, "0");
    return `${n} denial row(s) persisted (0 means GoTrue rolls the hook's writes back on denial)`;
  });
}

async function signupsOffVariant() {
  setMode("enforce");
  let id = null;
  await check("B1 signups off: public sign-up refused", async () => {
    const r = await call("/signup", { method: "POST", body: { email: "b1@example.test", password: PASSWORD } });
    assert.ok(r.status >= 400);
    assert.equal(userCount("b1@example.test"), 0);
    return `HTTP ${r.status} ${r.data?.error_code ?? r.data?.code ?? ""}`;
  });
  await check("B2 signups off: server create with a grant still works", async () => {
    grant("b2@example.test");
    const r = await adminCreate("b2@example.test");
    assert.equal(r.status, 200, JSON.stringify(r.data));
    id = r.data.id;
  });
  await check("B3 signups off: first-time native social sign-in refused", async () => {
    const r = await nativeSocial({ sub: "kc-b3", email: "b3@example.test", email_verified: true, name: "B Three" });
    assert.ok(r.error, JSON.stringify(r));
    // The app's callback (callbackSteps.isRegistrationRequired) must recognise this to send the person to Step 1.
    assert.match(r.description, /registration required|signups not allowed/i, JSON.stringify(r));
    assert.equal(userCount("b3@example.test"), 0);
    return `${r.error}: ${r.description}`;
  });
  await check("B4 signups off: verified native social sign-in links to the existing account", async () => {
    const r = await nativeSocial({ sub: "kc-b2", email: "b2@example.test", email_verified: true, name: "B Two" });
    assert.equal(r.userId, id, JSON.stringify(r));
  });
  await check("B5 signups off: magic link for an existing account still works", async () => {
    const link = await call("/admin/generate_link", { method: "POST", key: SERVICE, body: { type: "magiclink", email: "b2@example.test" } });
    assert.equal(link.status, 200, JSON.stringify(link.data));
  });
}

async function autoconfirmVariant() {
  setMode("enforce");
  const r0 = await adminCreate("c1@example.test");
  assert.equal(r0.status, 200);
  await check("C1 with Confirm email OFF, an UNVERIFIED provider email IS linked (production setting must be ON)", async () => {
    const r = await nativeSocial({ sub: "kc-c1-unverified", email: "c1@example.test", email_verified: false, name: "Someone Else" });
    assert.equal(r.userId, r0.data.id, `expected the documented risk to reproduce: ${JSON.stringify(r)}`);
    return "risk reproduced: GoTrue treats all provider emails as verified when mailer autoconfirm is on";
  });
}

const VARIANTS = { hook: hookVariant, "signups-off": signupsOffVariant, "autoconfirm-on": autoconfirmVariant };
await VARIANTS[VARIANT]();
for (const r of results) process.stdout.write(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.note ? `  (${r.note})` : ""}\n`);
const failed = results.filter((r) => !r.ok).length;
process.stdout.write(`\n${VARIANT}: ${results.length - failed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
