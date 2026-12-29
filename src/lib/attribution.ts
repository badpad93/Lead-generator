/**
 * First-touch marketing attribution (ANA-01, used by REG-07).
 *
 * The browser records where a visitor first came from (UTM tags, ad click
 * id, external referrer, landing page) in a first-party cookie. Server
 * routes that create leads read it and store a one-line summary on the
 * lead, so every lead carries its source. No third-party tracking.
 */
export const ATTRIBUTION_COOKIE = "vc_attr";
export const ATTRIBUTION_MAX_AGE = 60 * 60 * 24 * 90; // 90 days

export interface Attribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  gclid?: string;
  referrer?: string;
  landing?: string;
  at?: string;
}

const KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "referrer", "landing", "at"] as const;
const MAX_VALUE = 200;

function clean(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.replace(/[\u0000-\u001f]/g, "").trim().slice(0, MAX_VALUE);
  return t || undefined;
}

/** Keep only known keys with short, printable string values. */
export function sanitizeAttribution(raw: unknown): Attribution | null {
  if (!raw || typeof raw !== "object") return null;
  const out: Attribution = {};
  for (const k of KEYS) {
    const v = clean((raw as Record<string, unknown>)[k]);
    if (v) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

export function parseAttributionCookie(value: string | undefined | null): Attribution | null {
  if (!value) return null;
  try {
    return sanitizeAttribution(JSON.parse(decodeURIComponent(value)));
  } catch {
    return null;
  }
}

export function serializeAttribution(a: Attribution): string {
  return encodeURIComponent(JSON.stringify(a));
}

/** Host of a referrer URL, or undefined for same-site / invalid referrers. */
function externalReferrer(referrer: string, ownHost: string): string | undefined {
  try {
    const host = new URL(referrer).host;
    return host && host !== ownHost ? host : undefined;
  } catch {
    return undefined;
  }
}

const CAMPAIGN_KEYS = KEYS.filter((k) => k.startsWith("utm_") || k === "gclid");

/** Campaign parameters the sign-in bounce copies onto the signup URL (S4-01B). */
export const CAMPAIGN_PARAMS: readonly string[] = CAMPAIGN_KEYS;

/**
 * The page the visitor actually landed on. A signed-out visit to a gated
 * page is bounced to /signup?next=<page> (before S4-01B, /join?next=);
 * record that page, not the bounce (path only, same-origin only).
 */
function landingPath(url: URL): string {
  const next = url.pathname === "/join" || url.pathname === "/signup" ? url.searchParams.get("next") : null;
  if (next && next.startsWith("/") && !next.startsWith("//")) return next.split(/[?#]/)[0];
  return url.pathname;
}

/** Build the first-touch record from the landing URL ("direct" when there is no source). */
export function captureFromLanding(href: string, referrer: string, now = new Date()): Attribution | null {
  const url = new URL(href);
  const raw: Record<string, string | undefined> = {
    referrer: externalReferrer(referrer, url.host),
    landing: landingPath(url),
    at: now.toISOString(),
  };
  for (const k of CAMPAIGN_KEYS) raw[k] = url.searchParams.get(k) ?? undefined;
  const hasSource = Boolean(raw.referrer) || CAMPAIGN_KEYS.some((k) => raw[k]);
  return sanitizeAttribution(hasSource ? raw : { ...raw, referrer: "direct" });
}

/** One-line, human-readable summary for CRM notes, e.g. "utm_source=google · landing=/financing". */
export function attributionSummary(a: Attribution | null): string {
  if (!a) return "unknown";
  return KEYS.filter((k) => k !== "at" && a[k]).map((k) => `${k}=${a[k]}`).join(" · ") || "unknown";
}

/** Read the attribution cookie from a raw Cookie header. */
export function attributionFromCookieHeader(header: string | null): Attribution | null {
  if (!header) return null;
  const pair = header.split(/;\s*/).find((c) => c.startsWith(`${ATTRIBUTION_COOKIE}=`));
  return parseAttributionCookie(pair?.slice(ATTRIBUTION_COOKIE.length + 1));
}
