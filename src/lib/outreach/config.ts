/**
 * Apex founder outreach: campaign settings.
 *
 * The campaign is off unless APEX_OUTREACH_ENABLED is exactly "true", and it
 * never borrows the platform's global FROM_EMAIL: without an explicit Apex
 * sender it reports a blocker instead of sending from another address.
 * Outside production it may only reach the local mock provider or an
 * approved test inbox. Values here are configuration, never secrets.
 */

export const APPROVED_SENDER_DOMAIN = "apexaivending.com";
export const APPROVED_REPLY_TO = "james@apexaivending.com";
/** The founder approved this same link for the introductory and strategy calls. */
export const APPROVED_BOOKING_URL = "https://calendly.com/james-apexaivending/james-padden-apex-ai-vending";

export type OutreachBlocker =
  | "disabled"
  | "sender_missing"
  | "sender_not_apex_domain"
  | "postal_address_missing"
  | "app_url_missing";

export interface OutreachConfig {
  enabled: boolean;
  /** Display form, e.g. `James Padden <james@apexaivending.com>`. */
  from: string | null;
  replyTo: string;
  postalAddress: string | null;
  appUrl: string | null;
  production: boolean;
  /** True when the email provider is the local mock (tests only). */
  mockProvider: boolean;
  testRecipients: string[];
}

type Env = Record<string, string | undefined>;

const ADDRESS_RE = /<([^<>\s]+@[^<>\s]+)>\s*$|^([^<>\s]+@[^<>\s]+)$/;

/** The bare address inside `Name <addr>` or `addr`, lower-cased; null if malformed. */
export function senderAddress(from: string): string | null {
  const m = from.trim().match(ADDRESS_RE);
  const addr = (m?.[1] ?? m?.[2] ?? "").toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(addr) ? addr : null;
}

function isLocalUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const host = new URL(value).hostname;
    return host === "127.0.0.1" || host === "localhost";
  } catch {
    return false;
  }
}

export function readOutreachConfig(env: Env = process.env): OutreachConfig {
  const clean = (v: string | undefined) => (v && v.trim() ? v.trim() : null);
  return {
    enabled: env.APEX_OUTREACH_ENABLED === "true",
    from: clean(env.APEX_OUTREACH_FROM),
    replyTo: APPROVED_REPLY_TO,
    postalAddress: clean(env.APEX_OUTREACH_POSTAL_ADDRESS),
    appUrl: clean(env.NEXT_PUBLIC_APP_URL)?.replace(/\/+$/, "") ?? null,
    production: env.VERCEL_ENV === "production",
    mockProvider: isLocalUrl(env.RESEND_BASE_URL),
    testRecipients: (env.APEX_OUTREACH_TEST_RECIPIENTS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  };
}

/** Every reason the campaign must not send right now (empty means ready). */
export function outreachBlockers(cfg: OutreachConfig): OutreachBlocker[] {
  const out: OutreachBlocker[] = [];
  if (!cfg.enabled) out.push("disabled");
  if (!cfg.from) out.push("sender_missing");
  else if (senderAddress(cfg.from)?.split("@")[1] !== APPROVED_SENDER_DOMAIN) out.push("sender_not_apex_domain");
  if (!cfg.postalAddress) out.push("postal_address_missing");
  if (!cfg.appUrl) out.push("app_url_missing");
  return out;
}

/**
 * Outside production a message may only go to the local mock provider or an
 * address on the approved test list, so staging can never reach a customer.
 */
export function recipientAllowedHere(cfg: OutreachConfig, email: string): boolean {
  if (cfg.production) return true;
  if (cfg.mockProvider) return true;
  return cfg.testRecipients.includes(email.trim().toLowerCase());
}
