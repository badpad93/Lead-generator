import { NextResponse, type NextRequest } from "next/server";
import { loadCompletionProfile } from "./accountCompletion";
import { checkContact, COMPLETE_ACCOUNT_PATH, CONTACT_COOKIE } from "./contactGate";

/**
 * S4-01E: for customer API routes, after the caller is authenticated. A 403
 * with code CONTACT_REQUIRED (and where to go) when the account still needs
 * its contact details, a 503 when the check itself failed (never a grant),
 * or null to continue.
 */
export async function contactRequiredResponse(req: NextRequest, userId: string, authEmail: string | null = null): Promise<NextResponse | null> {
  try {
    const result = await checkContact(req.cookies.get(CONTACT_COOKIE)?.value, userId, authEmail, loadCompletionProfile);
    if (result.satisfied) return null;
    return NextResponse.json(
      { error: "Please complete your contact information to continue.", code: "CONTACT_REQUIRED", redirect: COMPLETE_ACCOUNT_PATH },
      { status: 403 },
    );
  } catch {
    return NextResponse.json({ error: "We couldn't check your account right now. Please try again." }, { status: 503 });
  }
}
