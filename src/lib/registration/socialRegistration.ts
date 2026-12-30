import { NextResponse, type NextRequest } from "next/server";
import { safeDestination } from "@/lib/experience/returnPath";
import { applyPendingToExistingAccount, createAccountFromPending, secureUnconfirmedAccount, sessionRedirect, type RegistrationChannel } from "./accounts";
import { appUrl } from "./appUrl";
import { findAuthUserIdByEmail } from "./authUsers";
import { authorizeUrl, encodeFlow, FLOW_COOKIE, FLOW_COOKIE_PATH, FLOW_TTL_SECONDS, newFlow, readFlow, verifiedIdentity, type FlowMode, type FlowState } from "./oidcFlow";
import { providerConfig, providerCredentials, type ProviderId } from "./oidcProviders";
import { lookupPending, REGISTRATION_COOKIE, type PendingLookup, type PendingRegistration } from "./pendingRegistration";

/**
 * S4-01E: server-controlled social registration and Yahoo sign-in.
 *
 * Register mode needs a live pending registration (Step 1) in this browser.
 * The provider's verified email then decides:
 *   - no account  -> the account is created with the stored contact details;
 *   - an account  -> no second account: missing contact details are filled
 *                    and the person is signed in to the existing account.
 * Login mode never creates an account: an unknown email is sent to Step 1
 * of registration with the destination kept (no email in the URL).
 */

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,60}[a-z0-9]$/;

export type Decision =
  | { kind: "sign_in"; userId: string; fill: PendingRegistration | null }
  | { kind: "create"; pending: PendingRegistration }
  | { kind: "register_first"; reason: "no_account" | "expired" };

/** What a verified identity leads to. Pure. */
export function decide(mode: FlowMode, existingUserId: string | null, lookup: PendingLookup): Decision {
  if (mode === "login") return existingUserId ? { kind: "sign_in", userId: existingUserId, fill: null } : { kind: "register_first", reason: "no_account" };
  if (lookup.state === "completed" && existingUserId && lookup.pending.userId === existingUserId) {
    return { kind: "sign_in", userId: existingUserId, fill: null };
  }
  if (lookup.state !== "pending") return { kind: "register_first", reason: "expired" };
  return existingUserId ? { kind: "sign_in", userId: existingUserId, fill: lookup.pending } : { kind: "create", pending: lookup.pending };
}

function secure(req: NextRequest): boolean {
  return req.nextUrl.protocol === "https:";
}

function signupUrl(params: Record<string, string | null | undefined>): string {
  const url = new URL("/signup", appUrl());
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  return url.toString();
}

function loginUrl(message: string, next: string | null, storefront: string | null): string {
  const url = new URL("/login", appUrl());
  url.searchParams.set("error", message);
  if (next) url.searchParams.set("redirect", next);
  if (storefront) url.searchParams.set("storefront", storefront);
  return url.toString();
}

function callbackUrl(flow: "registered" | "login", next: string | null, storefront: string | null): URL {
  const url = new URL("/auth/callback", appUrl());
  url.searchParams.set("flow", flow);
  if (next) url.searchParams.set("next", next);
  if (storefront) url.searchParams.set("storefront", storefront);
  return url;
}

function redirect(to: string): NextResponse {
  const res = NextResponse.redirect(to, 303);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

interface StartParams { mode: FlowMode; next: string | null; storefront: string | null }

function startParams(params: URLSearchParams): StartParams {
  const storefront = params.get("storefront") ?? "";
  return {
    // ?flow= is the pre-S4-01E name (old links); anything but "login" registers.
    mode: (params.get("mode") ?? params.get("flow")) === "login" ? "login" : "register",
    next: safeDestination(params.get("next")),
    storefront: SLUG_RE.test(storefront) ? storefront : null,
  };
}

function unavailable(provider: ProviderId, p: StartParams): NextResponse {
  if (p.mode === "register") return redirect(signupUrl({ step: "2", error: "provider_unavailable", next: p.next }));
  return redirect(loginUrl(`${providerConfig(provider).label} sign-in is not available right now.`, p.next, p.storefront));
}

async function hasLivePending(req: NextRequest): Promise<boolean> {
  const lookup = await lookupPending(req.cookies.get(REGISTRATION_COOKIE)?.value).catch(() => null);
  return lookup?.state === "pending";
}

/** GET /api/auth/{provider}?mode=register|login[&next=][&storefront=] */
export async function startProviderFlow(req: NextRequest, provider: ProviderId): Promise<NextResponse> {
  const p = startParams(req.nextUrl.searchParams);
  const creds = providerCredentials(provider);
  if (!creds) return unavailable(provider, p);
  if (p.mode === "register" && !(await hasLivePending(req))) return redirect(signupUrl({ notice: "expired", next: p.next }));
  const flow = newFlow({ provider, mode: p.mode, next: p.next, storefront: p.storefront });
  const res = redirect(authorizeUrl(providerConfig(provider), creds, flow));
  res.cookies.set(FLOW_COOKIE, encodeFlow(flow), { httpOnly: true, secure: secure(req), sameSite: "lax", path: FLOW_COOKIE_PATH, maxAge: FLOW_TTL_SECONDS });
  return res;
}

const IDENTITY_MESSAGES: Record<string, string> = {
  not_configured: "is not available right now. Please choose another way to sign in.",
  exchange: "sign-in didn't complete. Please try again.",
  id_token: "sign-in couldn't be verified. Please try again.",
  unverified_email: "didn't confirm a verified email address for this account. Please choose another way to sign in.",
};

function failure(flow: FlowState, code: string, label: string): NextResponse {
  if (flow.mode === "register") return redirect(signupUrl({ step: "2", error: code }));
  return redirect(loginUrl(`${label} ${IDENTITY_MESSAGES[code] ?? IDENTITY_MESSAGES.exchange}`, flow.next, flow.storefront));
}

/**
 * Sign the verified account in. If the sign-in link can't be issued, the
 * account (and any registration it used) already exists, so the person is
 * sent to sign in again, never back to a used-up registration step.
 */
async function signIn(email: string, target: URL, label: string): Promise<NextResponse> {
  const link = await sessionRedirect(email, target).catch(() => null);
  if (link) return redirect(link);
  const next = target.searchParams.get("next");
  return redirect(loginUrl(`Your account is ready. Please sign in with ${label} to continue.`, next, target.searchParams.get("storefront")));
}

async function carryOut(decision: Decision, email: string, flow: FlowState, channel: RegistrationChannel): Promise<NextResponse> {
  const label = providerConfig(flow.provider).label;
  if (decision.kind === "register_first") {
    return redirect(signupUrl({ notice: decision.reason === "no_account" ? "no-account" : "expired", next: flow.next }));
  }
  if (decision.kind === "create") {
    const created = await createAccountFromPending({ pending: decision.pending, email, password: null, channel, emailConfirmed: true });
    if (!created.ok) return failure(flow, created.code === "ACCOUNT_EXISTS" ? "exchange" : "save_failed", label);
    return signIn(email, callbackUrl("registered", decision.pending.next, decision.pending.storefrontSlug), label);
  }
  await secureUnconfirmedAccount(decision.userId);
  if (!decision.fill) return signIn(email, callbackUrl("login", flow.next, flow.storefront), label);
  await applyPendingToExistingAccount(decision.userId, email, { pending: decision.fill, channel });
  return signIn(email, callbackUrl("registered", decision.fill.next, decision.fill.storefrontSlug), label);
}

function clearCookies(res: NextResponse, req: NextRequest, decision: Decision | null): NextResponse {
  res.cookies.set(FLOW_COOKIE, "", { httpOnly: true, secure: secure(req), sameSite: "lax", path: FLOW_COOKIE_PATH, maxAge: 0 });
  if (decision && decision.kind !== "register_first" && (decision.kind === "create" || decision.fill)) {
    res.cookies.set(REGISTRATION_COOKIE, "", { httpOnly: true, secure: secure(req), sameSite: "lax", path: "/", maxAge: 0 });
  }
  return res;
}

/** The response when the callback cannot continue (no flow, cancelled, no code), else null. */
function earlyExit(flow: FlowState | null, params: URLSearchParams, label: string): NextResponse | null {
  if (!flow) return redirect(loginUrl(`Your ${label} sign-in expired. Please try again.`, null, null));
  if (!params.get("error") && params.get("code")) return null;
  if (flow.mode === "register") return redirect(signupUrl({ step: "2", error: "cancelled" }));
  return redirect(loginUrl(`${label} sign-in was cancelled.`, flow.next, flow.storefront));
}

async function resolveAndAct(req: NextRequest, provider: ProviderId, flow: FlowState, code: string): Promise<{ res: NextResponse; decision: Decision | null }> {
  const identity = await verifiedIdentity(provider, code, flow);
  if (!identity.ok) return { res: failure(flow, identity.reason, providerConfig(provider).label), decision: null };
  const pendingLookup = flow.mode === "register" ? lookupPending(req.cookies.get(REGISTRATION_COOKIE)?.value) : Promise.resolve<PendingLookup>({ state: "none" });
  const [existing, lookup] = await Promise.all([findAuthUserIdByEmail(identity.email), pendingLookup]);
  const decision = decide(flow.mode, existing, lookup);
  return { res: await carryOut(decision, identity.email, flow, provider), decision };
}

/** GET /api/auth/{provider}/callback */
export async function finishProviderFlow(req: NextRequest, provider: ProviderId): Promise<NextResponse> {
  const params = req.nextUrl.searchParams;
  const flow = readFlow(req.cookies.get(FLOW_COOKIE)?.value, provider, params.get("state"));
  const label = providerConfig(provider).label;
  const exit = earlyExit(flow, params, label);
  if (exit || !flow) return clearCookies(exit as NextResponse, req, null);
  try {
    const { res, decision } = await resolveAndAct(req, provider, flow, params.get("code") as string);
    return clearCookies(res, req, decision);
  } catch (e) {
    console.error(`[registration] ${provider} callback failed:`, e instanceof Error ? e.message.slice(0, 80) : "unknown");
    return clearCookies(failure(flow, "save_failed", label), req, null);
  }
}
