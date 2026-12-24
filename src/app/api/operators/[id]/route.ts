import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { PUBLIC_PROFILE_SELECT, publicOperatorProfile } from "@/lib/publicProfileShape";

/** GET /api/operators/[id] — get an operator's profile with listings */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // SEC-03: explicit public column allowlist — never select("*") here,
  // profiles carries plaintext payout/bank columns (migration 079).
  const { data: profile, error } = await supabaseAdmin
    .from("profiles")
    .select(PUBLIC_PROFILE_SELECT)
    .eq("id", id)
    .eq("role", "operator")
    .single();

  if (error || !profile) {
    return NextResponse.json({ error: "Operator not found" }, { status: 404 });
  }

  // Featured operators show their full public profile; others are
  // reduced to location + reputation. Allowlist-based either way.
  const safeProfile = publicOperatorProfile(profile as unknown as Record<string, unknown>);

  // Get their listings
  const { data: listings } = await supabaseAdmin
    .from("operator_listings")
    .select("*")
    .eq("operator_id", id)
    .order("created_at", { ascending: false });

  // Get reviews
  const { data: reviews } = await supabaseAdmin
    .from("reviews")
    .select("*, reviewer:profiles!reviewer_id(id, full_name)")
    .eq("reviewee_id", id)
    .order("created_at", { ascending: false })
    .limit(10);

  // Get match stats
  const { count: totalMatches } = await supabaseAdmin
    .from("matches")
    .select("*", { count: "exact", head: true })
    .eq("operator_id", id);

  const { count: installedCount } = await supabaseAdmin
    .from("matches")
    .select("*", { count: "exact", head: true })
    .eq("operator_id", id)
    .eq("status", "installed");

  return NextResponse.json({
    profile: safeProfile,
    listings: listings || [],
    reviews: reviews || [],
    stats: {
      totalMatches: totalMatches || 0,
      installed: installedCount || 0,
    },
  });
}
