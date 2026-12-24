/**
 * Public "teaser" shapes for marketplace rows (SEC-14).
 *
 * Several public GET endpoints returned `SELECT *` rows and subtracted a
 * few known-sensitive columns, so paid-lead fields (contact phone/email,
 * decision-maker name, seller name), seller contacts and internal IDs
 * reached anonymous callers. These helpers invert that to an allowlist,
 * modelled on src/lib/machineListings/publicShape.ts: only the columns
 * named here can reach a non-owner / non-admin / non-buyer response.
 *
 * Fields the UI reads but that are hidden in the teaser are returned as
 * explicit `null` so the response keys the frontend relies on stay stable.
 *
 * When adding a column to one of these tables, do NOT add it here unless
 * it is safe for anonymous visitors to see.
 */

type Row = Record<string, unknown>;

function pick(row: Row, columns: readonly string[]): Row {
  const out: Row = {};
  for (const col of columns) {
    if (col in row) out[col] = row[col];
  }
  return out;
}

// ─── vending_requests ────────────────────────────────────────────────

/** Columns of a vending request that are visible before purchase. */
export const PUBLIC_VENDING_REQUEST_COLUMNS = [
  "id",
  "title",
  "description",
  "city",
  "state",
  "location_type",
  "machine_types_wanted",
  "estimated_daily_traffic",
  "price",
  "commission_offered",
  "commission_notes",
  "urgency",
  "status",
  "is_public",
  "lead_type",
  "views",
  "created_at",
  "updated_at",
] as const;

/** Paid-lead / identifying fields hidden in the teaser (kept as null). */
export const HIDDEN_VENDING_REQUEST_FIELDS = [
  "location_name",
  "address",
  "zip",
  "contact_preference",
  "contact_phone",
  "contact_email",
  "decision_maker_name",
  "seller_name",
  "profiles",
] as const;

/** Old-format titles were "Type — BusinessName"; drop the business name. */
export function stripBusinessFromTitle(title: unknown): unknown {
  return typeof title === "string" && title.includes(" — ") ? title.split(" — ")[0] : title;
}

/** Imported-lead descriptions embed the original seller's details. */
export function stripImportedDescription(description: unknown): unknown {
  return typeof description === "string" && /Original seller|Imported lead/i.test(description)
    ? null
    : description;
}

export interface VendingRequestTeaserOptions {
  /** Operators see industry + zip-level info only (existing business rule). */
  isOperator?: boolean;
  /** Placeholder used by the browse list for operators. */
  locationNamePlaceholder?: string | null;
  /** Browse list shows operators the zip code (existing business rule). */
  keepZip?: boolean;
}

export function teaserVendingRequest(row: Row, opts: VendingRequestTeaserOptions = {}): Row {
  const out = pick(row, PUBLIC_VENDING_REQUEST_COLUMNS);
  for (const f of HIDDEN_VENDING_REQUEST_FIELDS) out[f] = null;
  out.title = stripBusinessFromTitle(row.title);
  out.description = opts.isOperator ? null : stripImportedDescription(row.description);
  if (opts.isOperator) out.city = null;
  if (opts.locationNamePlaceholder !== undefined) out.location_name = opts.locationNamePlaceholder;
  if (opts.keepZip) out.zip = row.zip ?? null;
  return out;
}

// ─── route_listings ──────────────────────────────────────────────────

export const PUBLIC_ROUTE_LISTING_COLUMNS = [
  "id",
  "title",
  "description",
  "city",
  "state",
  "num_machines",
  "num_locations",
  "monthly_revenue",
  "asking_price",
  "machine_types",
  "location_types",
  "includes_equipment",
  "includes_contracts",
  "status",
  "created_at",
  "updated_at",
] as const;

/** Statuses an anonymous visitor may open by ID (pending = unapproved). */
export const PUBLIC_ROUTE_STATUSES = ["active", "sold"] as const;

export function publicRouteListing(row: Row): Row {
  const out = pick(row, PUBLIC_ROUTE_LISTING_COLUMNS);
  const profile = row.profiles as Row | null | undefined;
  // Seller identity/contact is never public; keep only the trust badge.
  out.profiles = profile ? { verified: profile.verified ?? false } : null;
  return out;
}

// ─── user_listings (marketplace leads / locations / routes for sale) ──

export const PUBLIC_USER_LISTING_COLUMNS = [
  "id",
  "seller_id",
  "title",
  "description",
  "listing_type",
  "price",
  "city",
  "state",
  "zip",
  "entity_type",
  "foot_traffic",
  "square_footage",
  "business_type",
  "status",
  "is_public",
  "created_at",
  "updated_at",
] as const;

export const HIDDEN_USER_LISTING_FIELDS = [
  "contact_name",
  "contact_phone",
  "contact_email",
  "owner_name",
  "owner_email",
] as const;

/** Statuses an anonymous visitor may open by ID. */
export const PUBLIC_USER_LISTING_STATUSES = ["active", "sold"] as const;

export function publicUserListing(row: Row): Row {
  const out = pick(row, PUBLIC_USER_LISTING_COLUMNS);
  for (const f of HIDDEN_USER_LISTING_FIELDS) out[f] = null;
  const profile = row.profiles as Row | null | undefined;
  // Existing business rule: the seller's display name/company and
  // city/state are shown; never their contact details.
  out.profiles = profile ? pick(profile, ["full_name", "company_name", "city", "state"]) : null;
  return out;
}

/** Admin detail view: full row with contact fields nulled (unchanged behaviour). */
export function nullUserListingContacts(row: Row): Row {
  const out = { ...row };
  for (const f of HIDDEN_USER_LISTING_FIELDS) out[f] = null;
  return out;
}

/** Legacy denylist kept for admin list views (unchanged behaviour). */
export function withoutUserListingContacts(row: Row): Row {
  const out = { ...row };
  for (const f of HIDDEN_USER_LISTING_FIELDS) delete out[f];
  return out;
}
