import { canRepSeeLead, type ActingUser } from "@/lib/leadActivity";

/**
 * SEC-12 — record-level access rules for the sales CRM.
 *
 * These are the SAME rules the list routes apply inline, expressed as pure
 * predicates so detail and mutation routes (`/api/sales/<kind>/[id]/...`)
 * enforce exactly what the list shows:
 *
 *   lead   (src/app/api/sales/leads/route.ts)
 *          elevated (admin / director_of_sales / market_leader): any lead
 *          sales_manager: any ASSIGNED lead (not unassigned)
 *          sales: only leads assigned to them
 *   order  (src/app/api/sales/orders/route.ts)
 *          sales: orders they created or are the assigned rep on
 *          every other sales role: any order
 *   agreement
 *          sales: agreements they created, or whose source order they can
 *          access under the order rule; every other sales role: any.
 *          (The agreements list applies the same filter.)
 *   account / deal (src/app/api/sales/accounts|deals/route.ts)
 *          the list routes show every row to every sales user, so the detail
 *          rule is "any authenticated sales user". Kept in parity on purpose —
 *          scoping only the detail view would not protect data the list
 *          already returns, and orders are created against shared accounts.
 *
 * Pure (no DB, no env) so it is unit-testable.
 */

export type { ActingUser };

export interface OrderOwnership {
  created_by?: string | null;
  assigned_rep_id?: string | null;
}

export interface AgreementOwnership {
  created_by?: string | null;
  /** The linked source order's ownership, when the agreement has one. */
  order?: OrderOwnership | null;
}

export { canRepSeeLead };

export function canAccessLead(row: { assigned_to?: string | null }, user: ActingUser): boolean {
  return canRepSeeLead(row.assigned_to, user);
}

export function canAccessOrder(row: OrderOwnership, user: ActingUser): boolean {
  if (user.role !== "sales") return true;
  return (
    (Boolean(row.created_by) && row.created_by === user.id) ||
    (Boolean(row.assigned_rep_id) && row.assigned_rep_id === user.id)
  );
}

export function canAccessAgreement(row: AgreementOwnership, user: ActingUser): boolean {
  if (user.role !== "sales") return true;
  if (row.created_by && row.created_by === user.id) return true;
  if (row.order) return canAccessOrder(row.order, user);
  return false;
}

/** Accounts and deals: list parity — any authenticated sales user. */
export function canAccessSharedCrmRecord(_user: ActingUser): boolean {
  return true;
}
