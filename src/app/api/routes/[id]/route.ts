import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { PUBLIC_ROUTE_STATUSES, publicRouteListing } from "@/lib/publicListingShapes";
import { getRequesterContext } from "@/lib/requesterContext";

/** GET /api/routes/[id] — fetch a single route listing by ID */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  if (!id) {
    return NextResponse.json({ error: "Missing route ID" }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from("route_listings")
    .select("*, profiles!created_by(id, full_name, company_name, verified)")
    .eq("id", id)
    .single();

  if (error || !data) {
    return NextResponse.json({ error: "Route not found" }, { status: 404 });
  }

  // Owners and admins keep the full row.
  const requester = await getRequesterContext(req);
  if (requester && (requester.isAdmin || requester.id === data.created_by)) {
    return NextResponse.json(data);
  }

  // SEC-14: unapproved (pending) listings are not public.
  if (!(PUBLIC_ROUTE_STATUSES as readonly string[]).includes(data.status)) {
    return NextResponse.json({ error: "Route not found" }, { status: 404 });
  }

  // Allowlisted public shape — never contact_email/phone, created_by or
  // the seller's identity (the joined profile id/name used to leak it).
  return NextResponse.json(publicRouteListing(data as Record<string, unknown>));
}
