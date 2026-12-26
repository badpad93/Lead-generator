import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * REV-01 (measurement only): Lead Generator usage and entitlement health,
 * from data already stored. Every run saves a sales_call_lists row, so
 * usage per account needs no new table. Nothing here limits access: no
 * quota or price is decided in code (those are owner decisions).
 */

export interface UsageRow { user_id: string; name: string; role: string | null; runs: number; leads: number; failed: number }
export interface LeadGeneratorUsage {
  days: number;
  totals: { runs: number; leads: number; failed: number; accounts: number };
  top: UsageRow[];
  /** Subscriptions still marked active/trialing after their paid period ended. */
  expiredButActive: number;
}

interface ListRow { created_by: string | null; lead_count: number | null; status: string | null }
type Acc = { runs: number; leads: number; failed: number };

export function aggregateUsage(rows: ListRow[]): Map<string, Acc> {
  const byUser = new Map<string, Acc>();
  for (const r of rows) {
    if (!r.created_by) continue;
    const acc = byUser.get(r.created_by) ?? { runs: 0, leads: 0, failed: 0 };
    acc.runs += 1;
    acc.leads += Number(r.lead_count) || 0;
    if (r.status === "failed") acc.failed += 1;
    byUser.set(r.created_by, acc);
  }
  return byUser;
}

export function countExpiredButActive(subs: Array<{ status: string | null; current_period_end: string | null }>, now = new Date()): number {
  return subs.filter((s) => (s.status === "active" || s.status === "trialing") && s.current_period_end && new Date(s.current_period_end) < now).length;
}

async function names(ids: string[]): Promise<Map<string, { name: string; role: string | null }>> {
  if (ids.length === 0) return new Map();
  const { data } = await supabaseAdmin.from("profiles").select("id, full_name, company_name, role").in("id", ids);
  return new Map((data ?? []).map((p) => [String(p.id), { name: String(p.company_name || p.full_name || "Unnamed account"), role: (p.role as string | null) ?? null }]));
}

export async function leadGeneratorUsage(days: number, now = new Date()): Promise<LeadGeneratorUsage> {
  const since = new Date(now.getTime() - days * 86_400_000).toISOString();
  const [{ data: lists }, { data: subs }] = await Promise.all([
    supabaseAdmin.from("sales_call_lists").select("created_by, lead_count, status").gte("created_at", since).limit(10000),
    supabaseAdmin.from("lead_generator_subscriptions").select("status, current_period_end").in("status", ["active", "trialing"]),
  ]);
  const byUser = aggregateUsage((lists ?? []) as ListRow[]);
  const ranked = [...byUser.entries()].sort((a, b) => b[1].runs - a[1].runs).slice(0, 25);
  const who = await names(ranked.map(([id]) => id));
  const totals = { runs: 0, leads: 0, failed: 0, accounts: byUser.size };
  for (const a of byUser.values()) { totals.runs += a.runs; totals.leads += a.leads; totals.failed += a.failed; }
  return {
    days,
    totals,
    top: ranked.map(([id, a]) => ({ user_id: id, name: who.get(id)?.name ?? "Unknown account", role: who.get(id)?.role ?? null, ...a })),
    expiredButActive: countExpiredButActive((subs ?? []) as Array<{ status: string | null; current_period_end: string | null }>, now),
  };
}
