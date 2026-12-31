import { NextRequest, NextResponse } from "next/server";
import { getAuthUserFromRequest } from "@/lib/apiAuth";
import { getCapabilities } from "@/lib/capabilities/server";
import { buildNavigation } from "@/lib/capabilities/navigation";
import { sanitizeInterests } from "@/lib/experience/interests";
import { readIntent } from "@/lib/experience/returnPath";
import { retryCrmSyncFor } from "@/lib/registration/crmSync";

/**
 * GET /api/account/experience — the signed-in account's capabilities and
 * personalized navigation, resolved on the server from verified records.
 * Read-only and scoped to the caller. Interests are returned for display;
 * they never contribute to capabilities.
 */
export const dynamic = "force-dynamic";

function displayName(...candidates: unknown[]): string {
  const [profileName, metaName, email] = candidates.map((c) => String(c ?? "").trim());
  return profileName || metaName || email.split("@")[0];
}

export async function GET(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // S4-01E: every signed-in page loads this; retries a failed CRM write (no-op unless marked).
  await retryCrmSyncFor(user);
  const r = await getCapabilities(user);
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  return NextResponse.json(
    {
      kind: r.kind,
      capabilities: r.capabilities,
      locatorState: r.locatorState,
      storefrontSlug: r.storefrontSlug,
      storefrontLocked: r.storefrontLocked,
      navigation: buildNavigation(r),
      name: displayName(r.profile?.full_name, meta.full_name, user.email),
      email: user.email ?? "",
      interests: sanitizeInterests(meta.interests),
      onboarded: !!meta.onboarding_completed_at,
      signup: readIntent({ intent: meta.signup_intent, next: meta.signup_next }),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
