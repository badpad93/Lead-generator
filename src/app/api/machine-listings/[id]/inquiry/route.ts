import { NextRequest, NextResponse, after } from "next/server";
import { getUserIdFromRequest } from "@/lib/apiAuth";
import { contactRequiredResponse } from "@/lib/registration/contactGateApi";
import { inquirySchema, type InquiryInput } from "@/lib/vendingTrader/inquiry";
import { getTraderListing } from "@/lib/vendingTrader/server/inventory";
import { notifyInquiry, recordInquiry } from "@/lib/vendingTrader/server/inquiries";

export const dynamic = "force-dynamic";

async function readInput(req: NextRequest): Promise<InquiryInput | string> {
  const parsed = inquirySchema.safeParse(await req.json().catch(() => null));
  return parsed.success ? parsed.data : (parsed.error.issues.find((i) => i.code === "custom")?.message ?? "Please check your message and try again.");
}

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

async function submit(userId: string, listingId: string, input: InquiryInput): Promise<NextResponse> {
  const listing = await getTraderListing(listingId);
  if (!listing) return fail("This machine is no longer listed.", 404);
  const outcome = await recordInquiry({ userId, listingId: listing.id, input });
  if (outcome === "limit") return fail("You've already sent several messages about this machine. Our team will follow up with you.", 429);
  if (outcome === "duplicate") return NextResponse.json({ ok: true });
  after(() => notifyInquiry({ userId, listing, input }));
  return NextResponse.json({ ok: true }, { status: 201 });
}

/**
 * POST /api/machine-listings/[id]/inquiry: a buyer asks about a live
 * Vending Trader machine. Needs an account with complete contact details.
 * Saved against the listing and the buyer; never an order or a reservation.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserIdFromRequest(req);
  if (!userId) return fail("Please sign in to ask about this machine.", 401);
  const contactGate = await contactRequiredResponse(req, userId);
  if (contactGate) return contactGate;
  const input = await readInput(req);
  if (typeof input === "string") return fail(input, 400);
  try {
    return await submit(userId, (await params).id, input);
  } catch (e) {
    console.error("[vending-trader] inquiry failed", String(e));
    return fail("We couldn't save your message. Please try again.", 500);
  }
}
