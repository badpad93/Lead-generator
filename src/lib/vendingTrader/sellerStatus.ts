/** How a seller's own machine listing reads on My Listings. Pure module. */
import { classifyEquipment } from "./classification";

type Row = Record<string, unknown>;

/** Columns read for the seller's own list. */
export const SELLER_COLUMNS = "id, title, status, asking_price, city, state, condition, manufacturer_partner_id, brand_id, wholesale_price_cents, created_at";

export interface SellerListing {
  id: string;
  title: string;
  status: string;
  tone: "waiting" | "live" | "closed";
  note: string;
  price: number | null;
  place: string;
  /** The live page, when there is one. */
  href: string | null;
}

type Reading = Pick<SellerListing, "status" | "tone" | "note">;

const IN_REVIEW: Reading = { status: "In review", tone: "waiting", note: "Our team is reviewing it. Buyers can't see it yet." };
const PUBLISHED = "Buyers can see it. We'll contact you when someone is interested.";

const READINGS: Record<string, Reading> = {
  pending: IN_REVIEW,
  pending_review: IN_REVIEW,
  draft: { status: "Draft", tone: "waiting", note: "Not submitted yet." },
  approved: { status: "Approved", tone: "waiting", note: "Approved and waiting to be published." },
  changes_requested: { status: "Changes requested", tone: "waiting", note: "Contact our team to update it." },
  active: { status: "Published", tone: "live", note: PUBLISHED },
  sold: { status: "Sold", tone: "closed", note: "No longer shown to buyers." },
  rejected: { status: "Not approved", tone: "closed", note: "Contact our team to find out why." },
  inactive: { status: "Off the market", tone: "closed", note: "Not shown to buyers." },
};

function livePage(row: Row): string | null {
  if (row.status !== "active") return null;
  const resale = classifyEquipment(row) === "resale";
  return `${resale ? "/vending-trader" : "/machines-for-sale"}/${String(row.id)}`;
}

export function toSellerListing(row: Row): SellerListing {
  const price = Number(row.asking_price);
  return {
    id: String(row.id),
    title: String(row.title ?? "Vending machine"),
    ...(READINGS[String(row.status)] ?? IN_REVIEW),
    price: price > 0 ? price : null,
    place: [row.city, row.state].filter(Boolean).join(", "),
    href: livePage(row),
  };
}
