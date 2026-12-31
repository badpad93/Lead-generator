import crypto from "node:crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { Attribution } from "@/lib/attribution";
import type { RegistrationContact } from "./contactRules";

/**
 * S4-01E: Step 1 contact details, held server-side until an account exists.
 *
 * The browser keeps only an unguessable reference in an httpOnly cookie;
 * the table stores its SHA-256, so a database read never yields a usable
 * reference. A pending registration grants no access, sends nothing and
 * creates no CRM record. It expires after an hour of inactivity, completes
 * once (for one account), and expired or completed rows are deleted by
 * cleanup_registration_records().
 */

export const REGISTRATION_COOKIE = "vc_reg";
export const PENDING_TTL_MINUTES = 60;
/** Step 1 submissions allowed per network in the window (abuse control, never authorization). */
export const NETWORK_LIMIT = 20;
const NETWORK_WINDOW_MINUTES = 15;
const TABLE = "pending_registrations";
const COLUMNS = "id, first_name, last_name, phone, address, city, state, zip, role, intent, next_path, sales_rep, attribution, storefront_slug, status, user_id, attempts, expires_at";

export type RegistrationRole = "operator" | "locator" | "location_manager" | "customer";

export interface PendingContext {
  role: RegistrationRole;
  intent: string | null;
  next: string | null;
  salesRep: string | null;
  attribution: Attribution | null;
  storefrontSlug: string | null;
  networkHash: string | null;
}

export interface PendingRegistration extends RegistrationContact {
  id: string;
  role: RegistrationRole;
  intent: string | null;
  next: string | null;
  salesRep: string | null;
  attribution: Attribution | null;
  storefrontSlug: string | null;
  status: "pending" | "completed";
  userId: string | null;
  attempts: number;
  expiresAt: string;
}

export type PendingLookup =
  | { state: "none" }
  | { state: "expired" }
  | { state: "completed"; pending: PendingRegistration }
  | { state: "pending"; pending: PendingRegistration };

export function newReference(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashReference(reference: string): string {
  return crypto.createHash("sha256").update(reference).digest("hex");
}

/** A well-formed reference (43 base64url chars), else null. */
export function cleanReference(raw: string | null | undefined): string | null {
  return raw && /^[A-Za-z0-9_-]{43}$/.test(raw) ? raw : null;
}

function expiry(): string {
  return new Date(Date.now() + PENDING_TTL_MINUTES * 60_000).toISOString();
}

function rowFor(contact: RegistrationContact, ctx: PendingContext) {
  return {
    first_name: contact.firstName,
    last_name: contact.lastName,
    phone: contact.phone,
    address: contact.address,
    city: contact.city,
    state: contact.state,
    zip: contact.zip,
    role: ctx.role,
    intent: ctx.intent,
    next_path: ctx.next,
    sales_rep: ctx.salesRep,
    attribution: ctx.attribution,
    storefront_slug: ctx.storefrontSlug,
    updated_at: new Date().toISOString(),
    expires_at: expiry(),
  };
}

function fromRow(r: Record<string, unknown>): PendingRegistration {
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  const n = (v: unknown) => (typeof v === "string" && v ? v : null);
  return {
    id: s(r.id),
    firstName: s(r.first_name),
    lastName: s(r.last_name),
    phone: s(r.phone),
    address: s(r.address),
    city: s(r.city),
    state: s(r.state),
    zip: s(r.zip),
    role: (s(r.role) || "operator") as RegistrationRole,
    intent: n(r.intent),
    next: n(r.next_path),
    salesRep: n(r.sales_rep),
    attribution: (r.attribution as Attribution | null) ?? null,
    storefrontSlug: n(r.storefront_slug),
    status: r.status === "completed" ? "completed" : "pending",
    userId: n(r.user_id),
    attempts: Number(r.attempts ?? 0),
    expiresAt: s(r.expires_at),
  };
}

async function findByReference(reference: string): Promise<Record<string, unknown> | null> {
  const { data, error } = await supabaseAdmin.from(TABLE).select(COLUMNS).eq("token_hash", hashReference(reference)).maybeSingle();
  if (error) throw new Error(`pending lookup failed: ${error.code ?? "unknown"}`);
  return (data as Record<string, unknown> | null) ?? null;
}

/** The registration behind a browser reference. Throws only on infrastructure failure. */
export async function lookupPending(rawReference: string | null | undefined): Promise<PendingLookup> {
  const reference = cleanReference(rawReference);
  if (!reference) return { state: "none" };
  const row = await findByReference(reference);
  if (!row) return { state: "expired" };
  const pending = fromRow(row);
  if (pending.status === "completed") return { state: "completed", pending };
  if (Date.parse(pending.expiresAt) <= Date.now()) return { state: "expired" };
  return { state: "pending", pending };
}

/**
 * Save Step 1. An existing, still-pending reference is updated in place
 * (Back, corrections, retries); otherwise a new reference is issued.
 * Returns the reference to put in the cookie.
 */
export async function savePending(rawReference: string | null | undefined, contact: RegistrationContact, ctx: PendingContext): Promise<string> {
  const current = await lookupPending(rawReference);
  if (current.state === "pending") {
    const { error } = await supabaseAdmin.from(TABLE).update(rowFor(contact, ctx)).eq("id", current.pending.id).eq("status", "pending");
    if (error) throw new Error(`pending update failed: ${error.code ?? "unknown"}`);
    return cleanReference(rawReference) as string;
  }
  const reference = newReference();
  const { error } = await supabaseAdmin
    .from(TABLE)
    .insert({ ...rowFor(contact, ctx), token_hash: hashReference(reference), network_hash: ctx.networkHash });
  if (error) throw new Error(`pending insert failed: ${error.code ?? "unknown"}`);
  return reference;
}

/** Drop a reference the person abandoned ("Start over"). */
export async function discardPending(rawReference: string | null | undefined): Promise<void> {
  const reference = cleanReference(rawReference);
  if (!reference) return;
  await supabaseAdmin.from(TABLE).delete().eq("token_hash", hashReference(reference)).eq("status", "pending");
}

/**
 * Mark the registration completed for one account. Idempotent for the same
 * account; refuses to attach a registration already completed for another.
 */
export async function completePending(pending: PendingRegistration, userId: string): Promise<boolean> {
  if (pending.status === "completed") return pending.userId === userId;
  const { data, error } = await supabaseAdmin
    .from(TABLE)
    .update({ status: "completed", user_id: userId, completed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", pending.id)
    .eq("status", "pending")
    .select("id");
  if (error) throw new Error(`pending completion failed: ${error.code ?? "unknown"}`);
  if (Array.isArray(data) && data.length > 0) return true;
  const { data: row } = await supabaseAdmin.from(TABLE).select("user_id").eq("id", pending.id).maybeSingle();
  return (row as { user_id?: string } | null)?.user_id === userId;
}

/** Count an account-creation attempt against the reference (caps password guessing loops). */
export async function recordAttempt(pending: PendingRegistration): Promise<number> {
  const attempts = pending.attempts + 1;
  await supabaseAdmin.from(TABLE).update({ attempts }).eq("id", pending.id).eq("status", "pending");
  return attempts;
}

/** True when this network has started too many registrations recently. */
export async function networkOverLimit(networkHash: string | null): Promise<boolean> {
  if (!networkHash) return false;
  const since = new Date(Date.now() - NETWORK_WINDOW_MINUTES * 60_000).toISOString();
  const { count, error } = await supabaseAdmin
    .from(TABLE)
    .select("id", { count: "exact", head: true })
    .eq("network_hash", networkHash)
    .gte("created_at", since);
  if (error) return false;
  return (count ?? 0) >= NETWORK_LIMIT;
}

/** Occasionally remove expired references and grants (no scheduler needed). */
export async function maybeCleanup(random: () => number = Math.random): Promise<void> {
  if (random() > 0.05) return;
  const { error } = await supabaseAdmin.rpc("cleanup_registration_records");
  if (error) console.error("[registration] cleanup failed:", error.code ?? "unknown");
}
