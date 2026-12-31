import crypto from "node:crypto";
import { appUrl } from "./appUrl";
import { providerConfig, providerCredentials, trustedEmail, type Claims, type ProviderConfig, type ProviderCredentials, type ProviderId } from "./oidcProviders";
import { signValue, verifySignedValue } from "./serverKeys";

/**
 * S4-01E: authorization-code flow with PKCE (Google, Microsoft) for the
 * server-side registration and Yahoo sign-in.
 *
 * - state, nonce and the PKCE verifier live in a signed, httpOnly cookie
 *   scoped to /api/auth/ for ten minutes; the state is compared in constant
 *   time. No personal data goes into state, the URL or the cookie.
 * - The id_token comes straight from the provider's token endpoint over
 *   TLS, so its issuer is established by the TLS connection (OpenID Connect
 *   Core 3.1.3.7); iss, aud, exp and nonce are still checked.
 */

export const FLOW_COOKIE = "vc_oidc";
export const FLOW_COOKIE_PATH = "/api/auth/";
export const FLOW_TTL_SECONDS = 600;
const COOKIE_PURPOSE = "oidc-flow";
const CLOCK_SKEW_SECONDS = 120;

export type FlowMode = "register" | "login";

export interface FlowState {
  provider: ProviderId;
  mode: FlowMode;
  state: string;
  nonce: string;
  verifier: string;
  /** Sanitized same-origin destination, login mode only (registration keeps it server-side). */
  next: string | null;
  /** Branding context for the login screen (never authorization). */
  storefront: string | null;
  issuedAt: number;
}

const rand = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");

export function redirectUriFor(provider: ProviderId): string {
  return `${appUrl()}/api/auth/${provider}/callback`;
}

export function newFlow(opts: Pick<FlowState, "provider" | "mode" | "next" | "storefront">, now = Date.now()): FlowState {
  return { ...opts, state: rand(), nonce: rand(), verifier: rand(48), issuedAt: Math.floor(now / 1000) };
}

export function encodeFlow(flow: FlowState): string {
  return signValue(COOKIE_PURPOSE, Buffer.from(JSON.stringify(flow)).toString("base64url"));
}

/** The flow for this callback, when the cookie is authentic, fresh, for this provider and the state matches. */
export function readFlow(cookie: string | undefined, provider: ProviderId, stateParam: string | null, now = Date.now()): FlowState | null {
  const payload = verifySignedValue(COOKIE_PURPOSE, cookie);
  if (!payload || !stateParam) return null;
  let flow: FlowState;
  try {
    flow = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as FlowState;
  } catch {
    return null;
  }
  const fresh = Math.floor(now / 1000) - flow.issuedAt <= FLOW_TTL_SECONDS;
  return flow.provider === provider && fresh && sameString(flow.state, stateParam) ? flow : null;
}

function sameString(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function authorizeUrl(cfg: ProviderConfig, creds: ProviderCredentials, flow: FlowState): string {
  const url = new URL(cfg.authorizeUrl);
  const params: Record<string, string> = {
    client_id: creds.clientId,
    redirect_uri: redirectUriFor(cfg.id),
    response_type: "code",
    scope: cfg.scope,
    state: flow.state,
    nonce: flow.nonce,
    ...cfg.extraParams,
  };
  if (cfg.pkce) {
    params.code_challenge = crypto.createHash("sha256").update(flow.verifier).digest("base64url");
    params.code_challenge_method = "S256";
  }
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
}

interface TokenResponse { id_token?: string; access_token?: string }

async function exchangeCode(cfg: ProviderConfig, creds: ProviderCredentials, code: string, flow: FlowState): Promise<TokenResponse | null> {
  const body = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUriFor(cfg.id) });
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" };
  if (cfg.basicAuth) {
    headers.Authorization = `Basic ${Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString("base64")}`;
  } else {
    body.set("client_id", creds.clientId);
    body.set("client_secret", creds.clientSecret);
  }
  if (cfg.pkce) body.set("code_verifier", flow.verifier);
  const res = await fetch(cfg.tokenUrl, { method: "POST", headers, body, cache: "no-store" });
  if (!res.ok) return null;
  return (await res.json()) as TokenResponse;
}

export function decodeIdToken(idToken: string | undefined): Claims | null {
  const part = idToken?.split(".")[1];
  if (!part) return null;
  try {
    return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Claims;
  } catch {
    return null;
  }
}

export interface IdTokenCheck {
  cfg: ProviderConfig;
  clientId: string;
  claims: Claims;
  nonce: string;
  nowSeconds?: number;
}

/** Why the id_token is not acceptable for this flow, or null when it is. */
export function idTokenProblem({ cfg, clientId, claims, nonce, nowSeconds = Math.floor(Date.now() / 1000) }: IdTokenCheck): string | null {
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const checks: Array<[string, boolean]> = [
    ["issuer", cfg.issuerOk(String(claims.iss ?? ""), claims)],
    ["audience", aud.includes(clientId)],
    ["expired", typeof claims.exp === "number" && claims.exp + CLOCK_SKEW_SECONDS >= nowSeconds],
    ["nonce", claims.nonce === nonce],
    ["subject", typeof claims.sub === "string" && claims.sub !== ""],
  ];
  return checks.find(([, ok]) => !ok)?.[0] ?? null;
}

async function userinfo(cfg: ProviderConfig, accessToken: string | undefined): Promise<Claims> {
  if (!cfg.userinfoUrl || !accessToken) return {};
  const res = await fetch(cfg.userinfoUrl, { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" });
  return res.ok ? ((await res.json()) as Claims) : {};
}

export type IdentityResult =
  | { ok: true; email: string; subject: string }
  | { ok: false; reason: "not_configured" | "exchange" | "id_token" | "unverified_email" };

async function validatedClaims(cfg: ProviderConfig, creds: ProviderCredentials, code: string, flow: FlowState): Promise<{ claims: Claims; accessToken?: string } | "exchange" | "id_token"> {
  const tokens = await exchangeCode(cfg, creds, code, flow).catch(() => null);
  const claims = decodeIdToken(tokens?.id_token);
  if (!tokens || !claims) return "exchange";
  if (idTokenProblem({ cfg, clientId: creds.clientId, claims, nonce: flow.nonce })) return "id_token";
  return { claims, accessToken: tokens.access_token };
}

/** Yahoo may return the email only from userinfo; its subject must match the id_token's. */
async function withUserinfo(cfg: ProviderConfig, claims: Claims, accessToken: string | undefined): Promise<Claims> {
  if (claims.email) return claims;
  const extra = await userinfo(cfg, accessToken).catch(() => ({}) as Claims);
  return extra.sub === undefined || extra.sub === claims.sub ? { ...extra, ...claims } : claims;
}

/** Exchange the code and return the provider-verified email, or why not. */
export async function verifiedIdentity(provider: ProviderId, code: string, flow: FlowState): Promise<IdentityResult> {
  const cfg = providerConfig(provider);
  const creds = providerCredentials(provider);
  if (!creds) return { ok: false, reason: "not_configured" };
  const validated = await validatedClaims(cfg, creds, code, flow);
  if (typeof validated === "string") return { ok: false, reason: validated };
  const email = trustedEmail(provider, await withUserinfo(cfg, validated.claims, validated.accessToken));
  return email ? { ok: true, email, subject: String(validated.claims.sub) } : { ok: false, reason: "unverified_email" };
}
