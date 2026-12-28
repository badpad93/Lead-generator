import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { LeadScope } from "./followUps";

type AssignedProfile = { full_name: string | null; email: string | null };

/** The narrowing a lead query needs for a viewer's scope (see leadScopeFor). */
export function scopeFilter(scope: LeadScope): { column: "assigned_to"; op: "not-null" | "eq"; value?: string } | null {
  if (scope.kind === "assigned") return { column: "assigned_to", op: "not-null" };
  if (scope.kind === "own") return { column: "assigned_to", op: "eq", value: scope.userId };
  return null;
}

/**
 * Adds `assigned_profile` (name and email of the assigned rep). sales_leads
 * references auth.users, not profiles, so PostgREST cannot embed it.
 */
export async function withAssignedProfiles<L extends { assigned_to?: string | null }>(
  leads: L[],
): Promise<Array<L & { assigned_profile: AssignedProfile | null }>> {
  const ids = Array.from(new Set(leads.map((l) => l.assigned_to).filter(Boolean))) as string[];
  let nameById: Record<string, AssignedProfile> = {};
  if (ids.length > 0) {
    const { data: profiles } = await supabaseAdmin.from("profiles").select("id, full_name, email").in("id", ids);
    nameById = Object.fromEntries(
      (profiles || []).map((p) => [p.id, { full_name: p.full_name, email: p.email }]),
    );
  }
  return leads.map((l) => ({ ...l, assigned_profile: l.assigned_to ? nameById[l.assigned_to] || null : null }));
}
