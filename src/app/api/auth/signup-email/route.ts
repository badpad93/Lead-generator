import { NextResponse, type NextRequest } from "next/server";
import { createAndSendVerificationEmail } from "@/lib/emailVerification";
import { EMAIL_RE, PASSWORD_MIN_LENGTH } from "@/lib/experience/wizardSteps";
import { createAccountFromPending } from "@/lib/registration/accounts";
import { findAuthUserIdByEmail } from "@/lib/registration/authUsers";
import { lookupPending, recordAttempt, REGISTRATION_COOKIE } from "@/lib/registration/pendingRegistration";

/**
 * S4-01E Step 2 (email): creates the account ONLY for a live pending
 * registration in this browser. Name, phone and address come from that
 * server-side record; anything the request body says about them is
 * ignored. Email verification, duplicate-email handling and the password
 * rule are unchanged. The password is passed to Supabase Auth and never
 * stored or logged here.
 */
export const dynamic = "force-dynamic";

const MAX_ATTEMPTS = 10;
const EXPIRED = "Your registration session has expired. Please enter your information again.";
const FAILED = "We couldn't create your account. Please try again.";

function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function credentialProblem(email: string, password: string): string | null {
  if (!EMAIL_RE.test(email)) return "Please enter a valid email address";
  if (password.length < PASSWORD_MIN_LENGTH) return `Password must be at least ${PASSWORD_MIN_LENGTH} characters`;
  return null;
}

const accountExists = () =>
  json({ error: "An account already exists with this email. Please sign in using your existing method.", code: "ACCOUNT_EXISTS" }, 409);

export async function POST(req: NextRequest) {
  try {
    const body = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const problem = credentialProblem(email, password);
    if (problem) return json({ error: problem }, 400);

    const lookup = await lookupPending(req.cookies.get(REGISTRATION_COOKIE)?.value);
    if (lookup.state !== "pending") return json({ error: EXPIRED, code: "REGISTRATION_EXPIRED" }, 410);
    if ((await recordAttempt(lookup.pending)) > MAX_ATTEMPTS) {
      return json({ error: "Too many attempts. Please wait a few minutes and try again." }, 429);
    }
    if (await findAuthUserIdByEmail(email)) return accountExists();

    const pending = lookup.pending;
    const created = await createAccountFromPending({ pending, email, password, channel: "email", emailConfirmed: false });
    if (!created.ok) return created.code === "ACCOUNT_EXISTS" ? accountExists() : json({ error: FAILED }, 500);

    const verify = await createAndSendVerificationEmail({ userId: created.userId, email, firstName: pending.firstName, storefrontSlug: pending.storefrontSlug });
    // The account exists either way; /resend-verification can send another.
    if (!verify.ok) console.error("[signup-email] verification email failed");

    const res = json({ ok: true, email, next: pending.next });
    res.cookies.set(REGISTRATION_COOKIE, "", { httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "lax", path: "/", maxAge: 0 });
    return res;
  } catch (e) {
    console.error("[signup-email] failed:", e instanceof Error ? e.message.slice(0, 80) : "unknown");
    return json({ error: FAILED }, 500);
  }
}
