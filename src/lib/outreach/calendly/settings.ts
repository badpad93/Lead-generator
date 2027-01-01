/**
 * Calendly settings. The URIs identify the one founder account and the event
 * types this campaign follows; adding a dedicated strategy event type later is
 * a settings change, not a migration. Only the signing key is secret.
 */
export type EventKind = "intro" | "strategy" | "either";

export interface CalendlySettings {
  signingKey: string;
  userUri: string;
  eventTypes: Map<string, EventKind>;
}

type Env = Record<string, string | undefined>;

const API = "https://api\\.calendly\\.com";
const USER_RE = new RegExp(`^${API}/users/[A-Za-z0-9_-]+$`);
const EVENT_TYPE_RE = new RegExp(`^${API}/event_types/[A-Za-z0-9_-]+$`);

function isKind(value: string): value is EventKind {
  return value === "intro" || value === "strategy" || value === "either";
}

/** Parses `either=<uri>,strategy=<uri>`; null when any entry is not valid. */
export function parseEventTypes(value: string | undefined): Map<string, EventKind> | null {
  const out = new Map<string, EventKind>();
  for (const entry of (value ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const at = entry.indexOf("=");
    const kind = entry.slice(0, at);
    const uri = entry.slice(at + 1);
    if (!isKind(kind) || !EVENT_TYPE_RE.test(uri) || out.has(uri)) return null;
    out.set(uri, kind);
  }
  return out.size ? out : null;
}

const clean = (value: string | undefined) => value?.trim() ?? "";

/** Null unless every setting is present and well formed (fail closed). */
export function readCalendlySettings(env: Env = process.env): CalendlySettings | null {
  const signingKey = clean(env.CALENDLY_WEBHOOK_SIGNING_KEY);
  const userUri = clean(env.CALENDLY_USER_URI);
  const eventTypes = parseEventTypes(env.CALENDLY_EVENT_TYPES);
  if (signingKey.length < 32 || !USER_RE.test(userUri) || !eventTypes) return null;
  return { signingKey, userUri, eventTypes };
}
