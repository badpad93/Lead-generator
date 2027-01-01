/**
 * Server-only: buyer inquiries about Vending Trader machines, in the
 * existing commerce_listing_inquiries table (owner, listing, message).
 * No second pipeline, no lead assignment and no automated outreach: the
 * team is notified by email and reads them in the admin listings screen.
 */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendFormConfirmationEmails } from "@/lib/confirmationEmail";
import { MAX_OPEN_INQUIRIES, inquiryText, type InquiryInput } from "../inquiry";
import { formatPrice, type TraderDetail } from "../listing";

export interface NewInquiry {
  userId: string;
  listingId: string;
  input: InquiryInput;
}

/** Saves an inquiry once: the same message on the same machine is not repeated. */
export async function recordInquiry({ userId, listingId, input }: NewInquiry): Promise<"created" | "duplicate" | "limit"> {
  const message = inquiryText(input);
  const open = await supabaseAdmin
    .from("commerce_listing_inquiries")
    .select("id, message")
    .eq("user_id", userId)
    .eq("machine_listing_id", listingId)
    .eq("status", "new")
    .limit(MAX_OPEN_INQUIRIES);
  if (open.error) throw new Error(open.error.message);
  if (open.data.some((r) => r.message === message)) return "duplicate";
  if (open.data.length >= MAX_OPEN_INQUIRIES) return "limit";
  const { error } = await supabaseAdmin.from("commerce_listing_inquiries").insert({ user_id: userId, machine_listing_id: listingId, message, status: "new" });
  if (error) throw new Error(error.message);
  return "created";
}

/** Tells the team, and confirms to the buyer. The inquiry is already saved, so a mail failure only loses the notice. */
export async function notifyInquiry({ userId, listing, input }: { userId: string; listing: TraderDetail; input: InquiryInput }): Promise<void> {
  try {
    const [{ data: auth }, { data: profile }] = await Promise.all([
      supabaseAdmin.auth.admin.getUserById(userId),
      supabaseAdmin.from("profiles").select("full_name, phone").eq("id", userId).maybeSingle(),
    ]);
    const buyer = { email: auth.user?.email ?? null, name: (profile?.full_name as string | null) ?? null };
    await sendFormConfirmationEmails({
      formName: "Vending Trader Inquiry",
      submitterEmail: buyer.email,
      submitterName: buyer.name,
      fields: [
        { label: "Machine", value: listing.title },
        { label: "Asking Price", value: formatPrice(listing.price) },
        { label: "Location", value: listing.place },
        { label: "Listing ID", value: listing.id },
        { label: "Type", value: input.kind === "question" ? "Question" : "Interested in this machine" },
        { label: "Message", value: input.message },
        { label: "Buyer", value: buyer.name },
        { label: "Buyer Email", value: buyer.email },
        { label: "Buyer Phone", value: profile?.phone as string | null },
      ],
      adminSubject: `Vending Trader inquiry: ${listing.title}`,
    });
  } catch {
    console.error("[vending-trader] inquiry notice failed");
  }
}

export interface AdminInquiry {
  id: string;
  message: string;
  createdAt: string;
  status: string;
  listing: { id: string; title: string } | null;
  buyer: { name: string | null; email: string | null; phone: string | null } | null;
}

const RECENT = 50;

/** Newest first, for administrators only (the caller checks). */
export async function recentInquiries(): Promise<AdminInquiry[]> {
  const { data, error } = await supabaseAdmin
    .from("commerce_listing_inquiries")
    .select("id, user_id, machine_listing_id, message, status, created_at")
    .order("created_at", { ascending: false })
    .limit(RECENT);
  if (error) throw new Error(error.message);
  const ids = (key: "user_id" | "machine_listing_id") => [...new Set(data.map((r) => String(r[key])))];
  const [listings, buyers] = await Promise.all([
    supabaseAdmin.from("machine_listings").select("id, title").in("id", ids("machine_listing_id")),
    supabaseAdmin.from("profiles").select("id, full_name, email, phone").in("id", ids("user_id")),
  ]);
  const listing = new Map((listings.data ?? []).map((l) => [l.id as string, { id: l.id as string, title: l.title as string }]));
  const buyer = new Map((buyers.data ?? []).map((b) => [b.id as string, { name: b.full_name as string | null, email: b.email as string | null, phone: b.phone as string | null }]));
  return data.map((r) => ({
    id: r.id as string,
    message: (r.message as string | null) ?? "",
    createdAt: r.created_at as string,
    status: r.status as string,
    listing: listing.get(r.machine_listing_id as string) ?? null,
    buyer: buyer.get(r.user_id as string) ?? null,
  }));
}
