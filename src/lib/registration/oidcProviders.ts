/**
 * S4-01E: server-side OpenID Connect providers for registration (Google,
 * Microsoft) and Yahoo sign-in. Endpoints, issuers and the rule for when an
 * email address is trustworthy enough to identify an account.
 *
 * Email trust (prevents linking an account to an address nobody proved):
 * - Google: email_verified must be true.
 * - Microsoft: the email claim is mutable in work/school tenants, so it is
 *   trusted only for personal Microsoft accounts (consumer tenant) or when
 *   Microsoft asserts the domain owner verified it (xms_edov).
 * - Yahoo: email_verified true; when the claim is absent, only addresses on
 *   Yahoo-operated domains (Yahoo issued the address itself).
 */

export type ProviderId = "google" | "microsoft" | "yahoo";

export interface ProviderConfig {
  id: ProviderId;
  label: string;
  authorizeUrl: string;
  tokenUrl: string;
  userinfoUrl: string | null;
  scope: string;
  /** client_secret_basic (Yahoo) or client_secret_post. */
  basicAuth: boolean;
  pkce: boolean;
  extraParams: Record<string, string>;
  clientIdEnv: string;
  clientSecretEnv: string;
  issuerOk: (iss: string, claims: Claims) => boolean;
}

export type Claims = Record<string, unknown>;

const MS_CONSUMER_TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad";
const YAHOO_DOMAINS = /@(yahoo\.[a-z.]+|ymail\.com|rocketmail\.com|aol\.com|aim\.com)$/i;

/**
 * Loopback-only endpoint override for the local end-to-end suite (a mock
 * provider on 127.0.0.1). Ignored for any other value, so a production
 * deployment always talks to the real providers.
 */
export function testProviderBase(env: Record<string, string | undefined> = process.env): string | null {
  const base = env.AUTH_OIDC_TEST_BASE ?? "";
  return /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base) ? base : null;
}

const REAL: Record<ProviderId, ProviderConfig> = {
  google: {
    id: "google",
    label: "Google",
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    userinfoUrl: null,
    scope: "openid email profile",
    basicAuth: false,
    pkce: true,
    extraParams: { prompt: "select_account" },
    clientIdEnv: "GOOGLE_SIGNIN_CLIENT_ID",
    clientSecretEnv: "GOOGLE_SIGNIN_CLIENT_SECRET",
    issuerOk: (iss) => iss === "https://accounts.google.com" || iss === "accounts.google.com",
  },
  microsoft: {
    id: "microsoft",
    label: "Microsoft",
    authorizeUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    userinfoUrl: null,
    scope: "openid email profile",
    basicAuth: false,
    pkce: true,
    extraParams: { prompt: "select_account" },
    clientIdEnv: "MICROSOFT_SIGNIN_CLIENT_ID",
    clientSecretEnv: "MICROSOFT_SIGNIN_CLIENT_SECRET",
    issuerOk: (iss, claims) => typeof claims.tid === "string" && iss === `https://login.microsoftonline.com/${claims.tid}/v2.0`,
  },
  yahoo: {
    id: "yahoo",
    label: "Yahoo",
    authorizeUrl: "https://api.login.yahoo.com/oauth2/request_auth",
    tokenUrl: "https://api.login.yahoo.com/oauth2/get_token",
    userinfoUrl: "https://api.login.yahoo.com/openid/v1/userinfo",
    // Unchanged from the production Yahoo app: openid only, email from the
    // id_token / userinfo (see the Yahoo app's OpenID Connect permissions).
    scope: "openid",
    basicAuth: true,
    pkce: false,
    extraParams: {},
    clientIdEnv: "YAHOO_CLIENT_ID",
    clientSecretEnv: "YAHOO_CLIENT_SECRET",
    issuerOk: (iss) => iss === "https://api.login.yahoo.com",
  },
};

function testConfig(base: string, real: ProviderConfig): ProviderConfig {
  const root = `${base}/oidc/${real.id}`;
  return {
    ...real,
    authorizeUrl: `${root}/authorize`,
    tokenUrl: `${root}/token`,
    userinfoUrl: real.userinfoUrl ? `${root}/userinfo` : null,
    issuerOk: (iss) => iss === root,
  };
}

export function providerConfig(id: ProviderId, env: Record<string, string | undefined> = process.env): ProviderConfig {
  const base = testProviderBase(env);
  return base ? testConfig(base, REAL[id]) : REAL[id];
}

export function isProviderId(v: unknown): v is ProviderId {
  return v === "google" || v === "microsoft" || v === "yahoo";
}

export interface ProviderCredentials { clientId: string; clientSecret: string }

export function providerCredentials(id: ProviderId, env: Record<string, string | undefined> = process.env): ProviderCredentials | null {
  const cfg = REAL[id];
  const clientId = (env[cfg.clientIdEnv] ?? "").trim();
  const clientSecret = (env[cfg.clientSecretEnv] ?? "").trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** Which providers can run the server-side registration here (credentials configured). */
export function serverProviders(env: Record<string, string | undefined> = process.env): Record<ProviderId, boolean> {
  return {
    google: !!providerCredentials("google", env),
    microsoft: !!providerCredentials("microsoft", env),
    yahoo: !!providerCredentials("yahoo", env),
  };
}

const isTrue = (v: unknown) => v === true || v === "true" || v === 1 || v === "1";

function cleanEmail(v: unknown): string | null {
  const email = typeof v === "string" ? v.trim().toLowerCase() : "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

const TRUST: Record<ProviderId, (email: string, claims: Claims) => boolean> = {
  google: (_email, c) => isTrue(c.email_verified),
  microsoft: (_email, c) => c.tid === MS_CONSUMER_TENANT || isTrue(c.xms_edov),
  yahoo: (email, c) => isTrue(c.email_verified) || (c.email_verified === undefined && YAHOO_DOMAINS.test(email)),
};

/** The email that identifies the account, or null when the provider did not prove it. */
export function trustedEmail(id: ProviderId, claims: Claims): string | null {
  const email = cleanEmail(claims.email);
  return email && TRUST[id](email, claims) ? email : null;
}
