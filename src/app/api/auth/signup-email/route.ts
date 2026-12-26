import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { createAndSendVerificationEmail } from "@/lib/emailVerification";
import { resolveSignupRole } from "@/lib/auth/selfServiceRoles";
import { attributionFromCookieHeader } from "@/lib/attribution";
import { captureSignupLead, notifyLocatorApplication } from "@/lib/signupLead";
import { readIntent } from "@/lib/experience/returnPath";

interface SignupBody {
  firstName: string; lastName: string; companyName: string; salesRepName: string;
  email: string; phone: string; address: string; city: string; state: string; zip: string;
  password: string; role: string; storefrontSlug: string | null;
  intent: string | null; next: string | null;
}

const text = (v: unknown): string => String(v ?? "").trim();

/** Parse the request. Role is untrusted (SEC-01); intent/next are sanitized. */
function parseBody(body: Record<string, unknown>): SignupBody {
  const slug = text(body.storefront_slug).toLowerCase();
  const intent = readIntent({ intent: body.intent, next: body.next });
  return {
    firstName: text(body.first_name),
    lastName: text(body.last_name),
    companyName: text(body.company_name),
    salesRepName: text(body.sales_rep_name),
    email: text(body.email).toLowerCase(),
    // Sprint 2: contact and address details are optional at signup and
    // collected later where a step needs them. Older clients may still send them.
    phone: text(body.phone),
    address: text(body.address),
    city: text(body.city),
    state: text(body.state),
    zip: text(body.zip),
    password: String(body.password || ""),
    // SEC-01: only self-service roles (or the restricted storefront
    // "customer" role) are accepted; anything else becomes operator.
    role: resolveSignupRole(body.role),
    // Storefront-invite signups carry the tenant slug so the whole
    // verification leg (email + pages) wears the operator's brand.
    storefrontSlug: /^[a-z0-9][a-z0-9-]{1,60}[a-z0-9]$/.test(slug) ? slug : null,
    intent: intent.intent,
    next: intent.next,
  };
}

/** The first problem with the submission, or null. */
function signupProblem(b: Pick<SignupBody, "firstName" | "lastName" | "email" | "password">): string | null {
  if (!b.firstName) return "First name is required";
  if (!b.lastName) return "Last name is required";
  if (!b.email) return "Email is required";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) return "Please enter a valid email address";
  if (b.password.length < 8) return "Password must be at least 8 characters";
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const parsed = parseBody((await req.json()) as Record<string, unknown>);
    const problem = signupProblem(parsed);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    const { firstName, lastName, companyName, salesRepName, email, phone, address, city, state, zip, password, role, storefrontSlug } = parsed;

    // Check if a user with this email already exists (OAuth or email/password)
    const { data: existingList } = await supabaseAdmin.auth.admin.listUsers();
    const existing = existingList?.users?.find((u) => u.email?.toLowerCase() === email);
    if (existing) {
      return NextResponse.json(
        {
          error:
            "An account already exists with this email. Please sign in using your existing method or contact support to add password login.",
          code: "ACCOUNT_EXISTS",
        },
        { status: 409 },
      );
    }

    const fullName = `${firstName} ${lastName}`.trim();

    // Create the Supabase auth user. We start with email_confirm=false so they
    // need to click our verification email before email_confirmed_at is set.
    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: false,
      user_metadata: {
        full_name: fullName,
        first_name: firstName,
        last_name: lastName,
        phone,
        address,
        city,
        state,
        zip,
        role,
        provider: "email",
        // Sprint 2 intent preservation: where the visitor came from and
        // where to return once verified (sanitized above). Survives the
        // verification link being opened on another device.
        ...(parsed.intent ? { signup_intent: parsed.intent } : {}),
        ...(parsed.next ? { signup_next: parsed.next } : {}),
      },
    });

    if (createErr || !created.user) {
      // listUsers above only sees the first page; Supabase still enforces
      // unique emails, so report a duplicate the same way.
      if (/already (been )?registered|already exists/i.test(createErr?.message ?? "")) {
        return NextResponse.json({ error: "An account already exists with this email. Please sign in.", code: "ACCOUNT_EXISTS" }, { status: 409 });
      }
      return NextResponse.json(
        { error: createErr?.message || "Failed to create account" },
        { status: 500 },
      );
    }

    const userId = created.user.id;

    // Ensure profile row reflects our intended values (handle_new_user trigger
    // may have inserted a baseline). This error MUST be checked: an
    // unchecked failure here (e.g. the profiles_role_check constraint
    // rejecting a role value — exactly what happened when 'customer'
    // shipped before migration 180) leaves the account with the bare
    // trigger baseline (wrong role, no contact fields) and the user
    // strands on /complete-profile with no visible cause.
    const { error: profileErr } = await supabaseAdmin
      .from("profiles")
      .upsert(
        {
          id: userId,
          full_name: fullName,
          email,
          phone: phone || null,
          address: address || null,
          city: city || null,
          state: state || null,
          zip: zip || null,
          role,
          company_name: companyName || null,
          referring_sales_rep_name: salesRepName || null,
          email_verified: false,
        },
        { onConflict: "id" },
      );
    if (profileErr) {
      console.error("[signup-email] profile upsert failed:", profileErr);
      // Roll back the half-created auth user so the email isn't
      // burned on an account with a corrupt profile.
      try {
        await supabaseAdmin.auth.admin.deleteUser(userId);
      } catch {}
      return NextResponse.json(
        { error: `Account setup failed: ${profileErr.message}` },
        { status: 500 },
      );
    }

    // REG-07 / ONB-01: CRM lead (deduped by email) and the locator alert,
    // server-side. Best-effort: never blocks the account. The welcome email
    // follows email verification (/api/auth/verify-email).
    if (!storefrontSlug) {
      await recordSignupLead(req, { email, fullName, phone, address, city, state, zip, companyName, role });
    }

    // Send verification email
    const verifyResult = await createAndSendVerificationEmail({
      userId,
      email,
      firstName,
      storefrontSlug,
    });

    if (!verifyResult.ok) {
      // Account was created but email failed — log and return success anyway.
      // The user can resend from /resend-verification.
      console.error("[signup-email] verification email failed:", verifyResult.error);
    }

    return NextResponse.json({ ok: true, user_id: userId, email });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

interface NewSignup {
  email: string; fullName: string; phone: string; address: string; city: string;
  state: string; zip: string; companyName: string; role: string;
}

/** CRM lead + locator alert. A CRM problem never blocks the account. */
async function recordSignupLead(req: NextRequest, p: NewSignup): Promise<void> {
  try {
    const lead = await captureSignupLead({
      ...p,
      channel: "email",
      attribution: attributionFromCookieHeader(req.headers.get("cookie")),
    });
    if (lead.created && p.role === "locator") await notifyLocatorApplication(p.fullName || p.email, p.email);
  } catch (e) {
    console.error("[signup-email] lead capture failed:", e instanceof Error ? e.message : e);
  }
}
