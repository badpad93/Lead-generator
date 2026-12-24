import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getUserIdFromRequest } from "@/lib/apiAuth";
import { getAdminUserId } from "@/lib/adminAuth";
import {
  PUBLIC_USER_LISTING_STATUSES,
  publicUserListing,
  nullUserListingContacts,
} from "@/lib/publicListingShapes";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const { data, error } = await supabaseAdmin
    .from("user_listings")
    .select("*, profiles!seller_id(full_name, company_name, city, state)")
    .eq("id", id)
    .single();

  if (error || !data) {
    return NextResponse.json({ error: "Listing not found" }, { status: 404 });
  }

  // Seller and buyer see the full listing.
  const userId = await getUserIdFromRequest(req);
  if (userId && (data.seller_id === userId || (await hasPurchasedListing(id, userId)))) {
    return NextResponse.json(data);
  }

  // Admins keep the existing contact-stripped view of any listing.
  if (await getAdminUserId(req)) {
    return NextResponse.json(nullUserListingContacts(data as Record<string, unknown>));
  }

  // SEC-14: other users' unpublished / pending / removed listings are not
  // public, and public viewers get the allowlisted teaser only.
  if (!isPubliclyVisible(data)) {
    return NextResponse.json({ error: "Listing not found" }, { status: 404 });
  }
  return NextResponse.json(publicUserListing(data as Record<string, unknown>));
}

async function hasPurchasedListing(listingId: string, userId: string): Promise<boolean> {
  const { data: purchase } = await supabaseAdmin
    .from("user_listing_purchases")
    .select("id")
    .eq("listing_id", listingId)
    .eq("buyer_id", userId)
    .eq("status", "completed")
    .maybeSingle();
  return !!purchase;
}

function isPubliclyVisible(row: { is_public?: boolean | null; status?: string | null }): boolean {
  return row.is_public !== false && (PUBLIC_USER_LISTING_STATUSES as readonly string[]).includes(row.status ?? "");
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const userId = await getUserIdFromRequest(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isAdmin = !!(await getAdminUserId(req));

  const { data: listing } = await supabaseAdmin
    .from("user_listings")
    .select("seller_id")
    .eq("id", id)
    .single();

  if (!listing || (!isAdmin && listing.seller_id !== userId)) {
    return NextResponse.json({ error: "Not found or not your listing" }, { status: 404 });
  }

  const body = await req.json();
  const allowed = [
    "title", "description", "price", "city", "state", "zip",
    "entity_type", "foot_traffic", "square_footage", "business_type",
    "contact_name", "contact_phone", "contact_email", "status", "is_public",
  ];

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const key of allowed) {
    if (key in body) updates[key] = body[key];
  }

  if (updates.price !== undefined) {
    const p = Number(updates.price);
    if (p < 100 || p > 10000) {
      return NextResponse.json({ error: "Price must be between $100 and $10,000" }, { status: 400 });
    }
  }

  const { data, error } = await supabaseAdmin
    .from("user_listings")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Send approval email to seller when listing goes active
  if (updates.status === "active" && data) {
    try {
      const { data: sellerProfile } = await supabaseAdmin
        .from("profiles")
        .select("email, full_name")
        .eq("id", data.seller_id)
        .single();
      if (sellerProfile?.email) {
        const { sendListingApprovedEmail } = await import("@/lib/locationAgreementEmail");
        await sendListingApprovedEmail({
          to: sellerProfile.email,
          sellerName: sellerProfile.full_name || "Seller",
          listingTitle: data.title,
        });
      }
    } catch {
      // Best-effort
    }
  }

  return NextResponse.json(data);
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const userId = await getUserIdFromRequest(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isAdmin = !!(await getAdminUserId(req));

  let query = supabaseAdmin
    .from("user_listings")
    .update({ status: "removed", is_public: false, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (!isAdmin) {
    query = query.eq("seller_id", userId);
  }

  const { data, error } = await query.select("id").single();

  if (error || !data) {
    return NextResponse.json({ error: "Not found or not your listing" }, { status: 404 });
  }

  return NextResponse.json({ success: true });
}
