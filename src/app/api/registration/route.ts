import { NextResponse, type NextRequest } from "next/server";
import { resolveSignupRole } from "@/lib/auth/selfServiceRoles";
import { attributionFromCookieHeader } from "@/lib/attribution";
import { readIntent } from "@/lib/experience/returnPath";
import { cleanRep } from "@/lib/experience/signupHandoff";
import { contactFieldIssues, normalizeContact } from "@/lib/registration/contactRules";
import {
  discardPending, lookupPending, maybeCleanup, networkOverLimit, PENDING_TTL_MINUTES, REGISTRATION_COOKIE, savePending,
  type PendingContext,
} from "@/lib/registration/pendingRegistration";
import { forwardedAddress, networkHash } from "@/lib/registration/serverKeys";

/**
 * S4-01E Step 1. POST stores the seven contact fields server-side and
 * hands the browser an httpOnly reference; GET returns them to that same
 * browser (Back, reload); DELETE abandons them. Nothing here creates an
 * account, a CRM record or a message, and nothing is logged with the
 * details. Responses are never cached.
 */
export const dynamic = "force-dynamic";

const SAVE_FAILED = "We couldn't save your information. Please try again.";
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,60}[a-z0-9]$/;

function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function cookieOptions(req: NextRequest, maxAge: number) {
  return { httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "lax" as const, path: "/", maxAge };
}

function contextFrom(req: NextRequest, body: Record<string, unknown>): PendingContext {
  const intent = readIntent({ intent: body.intent, next: body.next });
  const slug = typeof body.storefront_slug === "string" ? body.storefront_slug.trim().toLowerCase() : "";
  const storefrontSlug = SLUG_RE.test(slug) ? slug : null;
  const role = resolveSignupRole(body.role);
  return {
    // The restricted storefront role only ever comes with a storefront.
    role: role === "customer" && !storefrontSlug ? "operator" : role,
    intent: intent.intent,
    next: intent.next,
    salesRep: cleanRep(body.rep),
    attribution: attributionFromCookieHeader(req.headers.get("cookie")),
    storefrontSlug,
    networkHash: networkHash(forwardedAddress(req.headers)),
  };
}

function contactInput(body: Record<string, unknown>) {
  return {
    firstName: body.first_name, lastName: body.last_name, phone: body.phone,
    address: body.address, city: body.city, state: body.state, zip: body.zip,
  };
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return json({ error: SAVE_FAILED }, 400);
  const input = contactInput(body);
  const contact = normalizeContact(input);
  if (!contact) return json({ error: "Please correct the highlighted fields.", issues: contactFieldIssues(input) }, 400);
  try {
    const ctx = contextFrom(req, body);
    if (await networkOverLimit(ctx.networkHash)) {
      return json({ error: "Too many registrations were started from this network. Please try again in a few minutes." }, 429);
    }
    const reference = await savePending(req.cookies.get(REGISTRATION_COOKIE)?.value, contact, ctx);
    await maybeCleanup();
    const res = json({ ok: true, next: ctx.next });
    res.cookies.set(REGISTRATION_COOKIE, reference, cookieOptions(req, PENDING_TTL_MINUTES * 60));
    return res;
  } catch (e) {
    console.error("[registration] step 1 save failed:", e instanceof Error ? e.message.slice(0, 80) : "unknown");
    return json({ error: SAVE_FAILED }, 500);
  }
}

export async function GET(req: NextRequest) {
  try {
    const lookup = await lookupPending(req.cookies.get(REGISTRATION_COOKIE)?.value);
    if (lookup.state !== "pending") return json({ state: lookup.state });
    const p = lookup.pending;
    return json({
      state: "pending",
      contact: { firstName: p.firstName, lastName: p.lastName, phone: p.phone, address: p.address, city: p.city, state: p.state, zip: p.zip },
      role: p.role, intent: p.intent, next: p.next, storefront: p.storefrontSlug, expiresAt: p.expiresAt,
    });
  } catch {
    return json({ state: "error", error: "We couldn't load your information. Please try again." }, 503);
  }
}

export async function DELETE(req: NextRequest) {
  await discardPending(req.cookies.get(REGISTRATION_COOKIE)?.value).catch(() => undefined);
  const res = json({ ok: true });
  res.cookies.set(REGISTRATION_COOKIE, "", cookieOptions(req, 0));
  return res;
}
