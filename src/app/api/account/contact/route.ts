import { NextResponse, type NextRequest } from "next/server";
import { getAuthUserFromRequest } from "@/lib/apiAuth";
import { contactStatus, saveAccountContact } from "@/lib/registration/accountCompletion";
import { contactFieldIssues, normalizeContact } from "@/lib/registration/contactRules";
import { CONTACT_COOKIE, contactCookieOptions, contactCookieValue } from "@/lib/registration/contactGate";

/**
 * S4-01E "Complete Your Account". GET: whether this account still needs
 * contact details, with what it has (prefill). POST: save the seven fields
 * on the persisted profile (the source of truth for the gate) and update
 * the CRM lead. Only the signed-in account; never cached.
 */
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

function stamp(res: NextResponse, req: NextRequest, userId: string): NextResponse {
  res.cookies.set(CONTACT_COOKIE, contactCookieValue(userId), contactCookieOptions(req.nextUrl.protocol === "https:"));
  return res;
}

export async function GET(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return json({ error: "Unauthorized" }, 401);
  try {
    const status = await contactStatus(user.id, user.email ?? null);
    const res = json({ required: status.required, complete: status.complete, email: status.email, contact: status.contact });
    return status.complete ? stamp(res, req, user.id) : res;
  } catch {
    return json({ error: "We couldn't load your account right now. Please try again." }, 503);
  }
}

export async function POST(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user?.email) return json({ error: "Unauthorized" }, 401);
  const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const input = {
    firstName: body.first_name, lastName: body.last_name, phone: body.phone,
    address: body.address, city: body.city, state: body.state, zip: body.zip,
  };
  const contact = normalizeContact(input);
  if (!contact) return json({ error: "Please correct the highlighted fields.", issues: contactFieldIssues(input) }, 400);
  try {
    await saveAccountContact(user.id, user.email, contact);
    return stamp(json({ ok: true }), req, user.id);
  } catch (e) {
    console.error("[account-contact] save failed:", e instanceof Error ? e.message.slice(0, 60) : "unknown");
    return json({ error: "We couldn't save your information. Please try again." }, 503);
  }
}
