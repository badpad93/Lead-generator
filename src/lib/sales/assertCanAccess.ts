import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { SalesUser } from "@/lib/salesAuth";
import {
  canAccessLead,
  canAccessOrder,
  canAccessAgreement,
  canAccessSharedCrmRecord,
  type ActingUser,
  type OrderOwnership,
} from "./accessRules";

/**
 * SEC-12 — the single server-side gate for `/api/sales/<kind>/[id]/...` routes.
 *
 * Usage, immediately after `getSalesUser`:
 *
 *   const denied = await assertCanAccess(user, "order", id);
 *   if (denied) return denied;
 *
 * Returns `null` when the user may act on the record, otherwise a ready
 * NextResponse (404 when the record does not exist, 403 when it exists but is
 * outside the user's scope). Rules live in ./accessRules (mirrors list routes).
 */
export type SalesRecordKind = "lead" | "order" | "agreement" | "account" | "deal";

const NOT_FOUND: Record<SalesRecordKind, string> = {
  lead: "Lead not found",
  order: "Order not found",
  agreement: "Agreement not found",
  account: "Account not found",
  deal: "Deal not found",
};

type Verdict = "ok" | "forbidden" | "not_found";

const verdict = (row: unknown, allowed: (r: never) => boolean): Verdict => {
  if (!row) return "not_found";
  return allowed(row as never) ? "ok" : "forbidden";
};

async function leadVerdict(user: ActingUser, id: string): Promise<Verdict> {
  const { data } = await supabaseAdmin
    .from("sales_leads")
    .select("id, assigned_to")
    .eq("id", id)
    .maybeSingle();
  return verdict(data, (r: { assigned_to: string | null }) => canAccessLead(r, user));
}

async function orderVerdict(user: ActingUser, id: string): Promise<Verdict> {
  const { data } = await supabaseAdmin
    .from("sales_orders")
    .select("id, created_by, assigned_rep_id")
    .eq("id", id)
    .maybeSingle();
  return verdict(data, (r: OrderOwnership) => canAccessOrder(r, user));
}

async function agreementSourceOrder(user: ActingUser, ag: { created_by: string | null; order_id: string | null }) {
  // Only a `sales` rep who did not create the agreement needs the order lookup.
  if (user.role !== "sales" || !ag.order_id || ag.created_by === user.id) return null;
  const { data } = await supabaseAdmin
    .from("sales_orders")
    .select("created_by, assigned_rep_id")
    .eq("id", ag.order_id)
    .maybeSingle();
  return (data as OrderOwnership | null) ?? null;
}

async function agreementVerdict(user: ActingUser, id: string): Promise<Verdict> {
  const { data } = await supabaseAdmin
    .from("purchase_agreements")
    .select("id, created_by, order_id")
    .eq("id", id)
    .maybeSingle();
  if (!data) return "not_found";
  const ag = data as { created_by: string | null; order_id: string | null };
  const order = await agreementSourceOrder(user, ag);
  return canAccessAgreement({ created_by: ag.created_by, order }, user) ? "ok" : "forbidden";
}

function sharedVerdict(table: "sales_accounts" | "sales_deals") {
  return async (user: ActingUser, id: string): Promise<Verdict> => {
    const { data } = await supabaseAdmin.from(table).select("id").eq("id", id).maybeSingle();
    return verdict(data, () => canAccessSharedCrmRecord(user));
  };
}

const VERDICTS: Record<SalesRecordKind, (user: ActingUser, id: string) => Promise<Verdict>> = {
  lead: leadVerdict,
  order: orderVerdict,
  agreement: agreementVerdict,
  account: sharedVerdict("sales_accounts"),
  deal: sharedVerdict("sales_deals"),
};

export async function canAccessRecord(
  user: ActingUser,
  kind: SalesRecordKind,
  id: string,
): Promise<Verdict> {
  if (!id) return "not_found";
  return VERDICTS[kind](user, id);
}

export async function assertCanAccess(
  user: ActingUser,
  kind: SalesRecordKind,
  id: string,
): Promise<NextResponse | null> {
  const result = await canAccessRecord(user, kind, id);
  if (result === "ok") return null;
  if (result === "not_found") {
    return NextResponse.json({ error: NOT_FOUND[kind] }, { status: 404 });
  }
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

export type SalesRecordGate =
  | { user: SalesUser; denied: null }
  | { user: null; denied: NextResponse };

/**
 * `getSalesUser` result + record check in one step, for handlers where a
 * separate `if (!user)` and `if (denied)` would be redundant:
 *
 *   const gate = await gateSalesRecord(await getSalesUser(req), "order", id);
 *   if (gate.denied) return gate.denied;
 *   const user = gate.user;
 */
export async function gateSalesRecord(
  user: SalesUser | null,
  kind: SalesRecordKind,
  id: string,
): Promise<SalesRecordGate> {
  if (!user) return { user: null, denied: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  const denied = await assertCanAccess(user, kind, id);
  return denied ? { user: null, denied } : { user, denied: null };
}

/** Check several optional record references (falsy ids are skipped). */
export async function assertCanAccessAll(
  user: ActingUser,
  refs: Array<[SalesRecordKind, unknown]>,
): Promise<NextResponse | null> {
  for (const [kind, id] of refs) {
    if (!id) continue;
    const denied = await assertCanAccess(user, kind, String(id));
    if (denied) return denied;
  }
  return null;
}
