import { NextRequest, NextResponse } from "next/server";
import { verifyEmailToken } from "@/lib/emailVerification";
import { sendWelcomeOnce } from "@/lib/signupLead";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { readIntent } from "@/lib/experience/returnPath";

/**
 * S4-01B: where the person was headed when they signed up (saved on the
 * account at signup, re-checked here), so the verified screen can send them
 * back there. Only a same-origin, non-auth path; null when there is none.
 */
async function signupDestination(userId: string): Promise<{ intent: string | null; next: string | null }> {
  try {
    const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
    const meta = (data?.user?.user_metadata ?? {}) as Record<string, unknown>;
    return readIntent({ intent: meta.signup_intent, next: meta.signup_next });
  } catch {
    return { intent: null, next: null };
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const token = String(body.token || "");
    const result = await verifyEmailToken(token);
    if (!result.ok) {
      return NextResponse.json({ error: result.error || "Verification failed" }, { status: 400 });
    }
    // REG-07: welcome email after the address is proven (once per account).
    if (result.userId) await sendWelcomeOnce(result.userId);
    const destination = result.userId ? await signupDestination(result.userId) : { intent: null, next: null };
    return NextResponse.json({ ok: true, email: result.email, ...destination });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
