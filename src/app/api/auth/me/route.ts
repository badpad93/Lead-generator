import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { resubmitIfChangesRequested } from "@/lib/locatorReview";
import { createClient } from "@supabase/supabase-js";
import { resolveSignupRole, canSelfChangeRole } from "@/lib/auth/selfServiceRoles";
import { retryPendingCrmSync } from "@/lib/registration/crmSync";

/** GET /api/auth/me — get current user's profile */
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const token = authHeader.replace("Bearer ", "");

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const { data: { user }, error: authError } = await supabase.auth.getUser(token);

  if (authError || !user) {
    return NextResponse.json({ error: "Invalid token" }, { status: 401 });
  }

  const { data: profile, error } = await supabaseAdmin
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (error || !profile) {
    // Auto-create profile from auth user data (e.g. Google OAuth users)
    const meta = user.user_metadata || {};
    const fullName =
      meta.full_name ||
      meta.name ||
      meta.custom_claims?.global_name ||
      user.email?.split("@")[0] ||
      "User";

    // SEC-09: user_metadata is writable by the user (auth.updateUser),
    // so a metadata role is only honoured if it is a self-service role.
    // Staff/partner roles (incl. director_of_sales, market_leader,
    // sales_manager) can never be reached this way.
    const resolvedRole = resolveSignupRole(meta.role);

    const newProfile: Record<string, unknown> = {
      id: user.id,
      email: user.email || "",
      full_name: fullName,
      role: resolvedRole,
      country: "US",
      verified: false,
      rating: 0,
      review_count: 0,
    };

    if (resolvedRole === "locator") {
      newProfile.locator_status = "pending_approval";
    }

    const { data: created, error: insertError } = await supabaseAdmin
      .from("profiles")
      .upsert(newProfile, { onConflict: "id" })
      .select("*")
      .single();

    if (insertError || !created) {
      return NextResponse.json({ error: "Could not create profile" }, { status: 500 });
    }

    return NextResponse.json(created);
  }

  // S4-01E: a CRM write that failed during registration or completion is
  // retried here (idempotent; only when the marker is set).
  await retryPendingCrmSync(user, profile);
  return NextResponse.json(withReviewNote(profile, user.app_metadata));
}

/** PATCH /api/auth/me — update current user's profile */
export async function PATCH(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const token = authHeader.replace("Bearer ", "");

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const { data: { user }, error: authError } = await supabase.auth.getUser(token);

  if (authError || !user) {
    return NextResponse.json({ error: "Invalid token" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const allowedFields = [
      "full_name", "company_name", "phone", "website", "bio",
      "address", "city", "state", "zip", "role",
      "digest_opt_in", "digest_frequency",
      "payout_method", "payout_email", "payout_bank_name",
      "payout_routing_number", "payout_account_number", "payout_notes",
    ];
    // SEC-09: role changes use an ALLOWLIST, not a denylist. Only
    // operator / locator / location_manager can be chosen here, and only
    // by users who currently hold a self-service role. Staff, partner
    // (placement_partner, manufacturer_partner) and storefront-customer
    // roles are granted/changed only by staff via admin routes. This also
    // keeps elevated users from accidentally demoting themselves (e.g. an
    // admin filling out /complete-profile).
    const { data: currentProfile } = await supabaseAdmin
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    const currentRole = currentProfile?.role || "";

    const updates: Partial<Record<string, string | null>> = {};
    for (const field of allowedFields) {
      if (field in body) {
        if (field === "role") {
          // Silently ignore disallowed role changes (callers such as
          // /complete-profile always send a role) so other fields still save.
          if (body.role === currentRole) continue;
          if (!canSelfChangeRole(currentRole, body.role)) continue;
        }
        updates[field] = body[field];
      }
    }

    if (updates.role === "locator") {
      updates.locator_status = "pending_approval";
    }

    const { data, error } = await supabaseAdmin
      .from("profiles")
      .update(updates as never)
      .eq("id", user.id)
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    // Mirror phone + address fields into auth user_metadata so the
    // middleware gates see them without a DB call on every request. Only
    // fires when the relevant fields are part of this update.
    const metaSync: Record<string, string> = {};
    if ("phone" in updates && typeof updates.phone === "string" && updates.phone.trim()) metaSync.phone = updates.phone.trim();
    if ("address" in updates && typeof updates.address === "string" && updates.address.trim()) metaSync.address = updates.address.trim();
    if ("city" in updates && typeof updates.city === "string" && updates.city.trim()) metaSync.city = updates.city.trim();
    if ("state" in updates && typeof updates.state === "string" && updates.state.trim()) metaSync.state = updates.state.trim();
    if ("zip" in updates && typeof updates.zip === "string" && updates.zip.trim()) metaSync.zip = updates.zip.trim();
    if (Object.keys(metaSync).length > 0) {
      try {
        await supabaseAdmin.auth.admin.updateUserById(user.id, {
          user_metadata: { ...(user.user_metadata || {}), ...metaSync },
        });
      } catch { /* non-critical — DB is source of truth */ }
    }

    if (
      data.role === "operator" &&
      data.address &&
      data.city &&
      data.state &&
      data.zip
    ) {
      const { count } = await supabaseAdmin
        .from("operator_listings")
        .select("id", { count: "exact", head: true })
        .eq("operator_id", user.id);

      if (count === 0) {
        const title = data.company_name
          ? `${data.company_name} — Vending Operator`
          : `${data.full_name} — Vending Operator`;

        await supabaseAdmin.from("operator_listings").insert({
          operator_id: user.id,
          title,
          description: null,
          machine_types: ["snack", "beverage", "combo"],
          service_radius_miles: 50,
          cities_served: [data.city],
          states_served: [data.state],
          accepts_commission: true,
          min_daily_traffic: 0,
          machine_count_available: 1,
          status: "available",
          featured: false,
        });
      }
    }

    // ONB-01: a locator who fixed what the team asked for goes back to review.
    const resubmitted = await resubmitIfChangesRequested(data);
    return NextResponse.json(resubmitted ? { ...data, locator_status: resubmitted } : data);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Unknown error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/** ONB-01: the reviewer's note is shown to the locator while changes are requested. */
function withReviewNote(profile: Record<string, unknown>, appMeta: Record<string, unknown> | undefined) {
  if (profile.role !== "locator" || profile.locator_status !== "changes_requested") return profile;
  const note = appMeta?.locator_review_note;
  return { ...profile, locator_review_note: typeof note === "string" ? note : null };
}
