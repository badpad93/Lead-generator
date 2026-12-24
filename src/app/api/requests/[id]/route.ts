import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getUserIdFromRequest } from "@/lib/apiAuth";

/** GET /api/requests/[id] — get a single vending request */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const requesterId = await getUserIdFromRequest(req);

  let requesterRole: string | null = null;
  if (requesterId) {
    const { data: requesterProfile } = await supabaseAdmin
      .from("profiles")
      .select("role")
      .eq("id", requesterId)
      .single();
    requesterRole = requesterProfile?.role ?? null;
  }
  const isOperator = requesterRole === "operator";

  // Increment view count (best-effort)
  try {
    const { data: cur } = await supabaseAdmin.from("vending_requests").select("views").eq("id", id).single();
    if (cur) await supabaseAdmin.from("vending_requests").update({ views: (cur.views || 0) + 1 }).eq("id", id);
  } catch { /* ignore */ }

  const { data, error } = await supabaseAdmin
    .from("vending_requests")
    .select("*, profiles!created_by(id, full_name, company_name, verified, city, state, rating, review_count)")
    .eq("id", id)
    .neq("city", "").neq("state", "").not("city", "is", null).not("state", "is", null)
    .neq("city", "Unknown").neq("state", "Unknown").neq("city", "unknown").neq("state", "unknown")
    .single();

  if (error || !data) {
    return NextResponse.json({ error: "Request not found" }, { status: 404 });
  }

  // Check if the requester has purchased this lead
  let isBuyer = false;
  if (requesterId) {
    const { data: purchase } = await supabaseAdmin
      .from("lead_purchases")
      .select("id")
      .eq("user_id", requesterId)
      .eq("request_id", id)
      .eq("status", "completed")
      .limit(1)
      .maybeSingle();
    isBuyer = !!purchase;
  }

  // Block access to purchased leads unless the viewer is the buyer or the owner
  if (!data.is_public || data.status === "matched") {
    const isOwner = requesterId && requesterId === data.created_by;

    if (!isOwner && !isBuyer) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 });
    }
  }

  // Strip sensitive fields for anyone who has NOT purchased this lead
  if (!isBuyer) {
    // Remove business name from title (old format: "Type — BusinessName")
    const safeTitle = typeof data.title === "string" && data.title.includes(" — ")
      ? data.title.split(" — ")[0]
      : data.title;

    // Strip imported lead descriptions for all users
    const safeDescription = typeof data.description === "string" &&
      /Original seller|Imported lead/i.test(data.description)
        ? null
        : data.description;

    return NextResponse.json({
      ...data,
      title: safeTitle,
      description: isOperator ? null : safeDescription,
      location_name: null,
      address: null,
      zip: null,
      contact_preference: null,
      profiles: null,
      // Operators also lose city
      ...(isOperator ? { city: null } : {}),
    });
  }

  return NextResponse.json(data);
}

/**
 * Owner check for mutations: 404 if the request does not exist, 403 if
 * the caller is not its creator. Returns null when the caller may proceed.
 * The subsequent update/delete also keeps `.eq("created_by", userId)` as a
 * second guard.
 */
async function assertRequestOwner(id: string, userId: string): Promise<NextResponse | null> {
  const { data: existing } = await supabaseAdmin
    .from("vending_requests")
    .select("id, created_by")
    .eq("id", id)
    .maybeSingle();
  if (!existing) {
    return NextResponse.json({ error: "Request not found" }, { status: 404 });
  }
  if (existing.created_by !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

/** PATCH /api/requests/[id] — update request status (owner only) */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  // SEC-05: identity from the verified session/Bearer token, never from
  // the client-controlled `x-user-id` header.
  const userId = await getUserIdFromRequest(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const denied = await assertRequestOwner(id, userId);
  if (denied) return denied;

  const body = await req.json();
  const { status } = body;

  if (!status || !["open", "matched", "closed"].includes(status)) {
    return NextResponse.json(
      { error: "Invalid status. Must be open, matched, or closed." },
      { status: 400 }
    );
  }

  const { data, error } = await supabaseAdmin
    .from("vending_requests")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("created_by", userId)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!data) {
    return NextResponse.json({ error: "Not found or not owner" }, { status: 404 });
  }

  return NextResponse.json(data);
}

/** DELETE /api/requests/[id] — delete a request (owner only) */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  // SEC-05: identity from the verified session/Bearer token only.
  const userId = await getUserIdFromRequest(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const denied = await assertRequestOwner(id, userId);
  if (denied) return denied;

  const { error } = await supabaseAdmin
    .from("vending_requests")
    .delete()
    .eq("id", id)
    .eq("created_by", userId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
