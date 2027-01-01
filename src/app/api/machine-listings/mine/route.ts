import { NextRequest, NextResponse } from "next/server";
import { getUserIdFromRequest } from "@/lib/apiAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { SELLER_COLUMNS, toSellerListing } from "@/lib/vendingTrader/sellerStatus";

export const dynamic = "force-dynamic";

const MAX = 100;

/** GET /api/machine-listings/mine: the signed-in seller's own machines and where each one stands. */
export async function GET(req: NextRequest) {
  const userId = await getUserIdFromRequest(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data, error } = await supabaseAdmin
    .from("machine_listings")
    .select(SELLER_COLUMNS)
    .eq("created_by", userId)
    .order("created_at", { ascending: false })
    .limit(MAX);
  if (error) return NextResponse.json({ error: "Could not load your machines." }, { status: 500 });
  return NextResponse.json({ listings: data.map(toSellerListing) });
}
