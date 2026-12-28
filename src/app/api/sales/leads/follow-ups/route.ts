import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getSalesUser } from "@/lib/salesAuth";
import {
  CLOSED_LEAD_STATUSES, FOLLOW_UP_LIMIT, leadScopeFor, resolveFollowUpWindow,
  type FollowUpWindow, type LeadScope,
} from "@/lib/sales/followUps";
import { scopeFilter, withAssignedProfiles } from "@/lib/sales/leadOwners";

/**
 * GET /api/sales/leads/follow-ups?day_start=&day_end=&new_before=
 *
 * S4-01: leads whose follow-up is due by the end of the caller's day, and new
 * leads nobody has contacted after one business day. Read-only; the caller
 * sees exactly the leads the lead list shows them.
 */
function leadQuery(scope: LeadScope, head = false) {
  let query = supabaseAdmin.from("sales_leads").select("*", { count: "exact", head });
  const filter = scopeFilter(scope);
  if (filter?.op === "not-null") query = query.not(filter.column, "is", null);
  if (filter?.op === "eq") query = query.eq(filter.column, filter.value as string);
  return query;
}

const CLOSED = `(${CLOSED_LEAD_STATUSES.join(",")})`;

function dueQuery(scope: LeadScope, window: FollowUpWindow) {
  return leadQuery(scope)
    .not("status", "in", CLOSED)
    .not("next_followup_at", "is", null)
    .lte("next_followup_at", window.dayEnd)
    .order("next_followup_at", { ascending: true })
    .limit(FOLLOW_UP_LIMIT);
}

function overdueCount(scope: LeadScope, window: FollowUpWindow) {
  return leadQuery(scope, true)
    .not("status", "in", CLOSED)
    .lt("next_followup_at", window.dayStart);
}

function notContactedQuery(scope: LeadScope, window: FollowUpWindow) {
  return leadQuery(scope)
    .eq("status", "new")
    .is("last_contacted_at", null)
    .is("next_followup_at", null)
    .lte("created_at", window.newBefore)
    .order("created_at", { ascending: true })
    .limit(FOLLOW_UP_LIMIT);
}

type QueueResult = { data: Record<string, unknown>[] | null; count: number | null; error: { message: string } | null };

function total(result: QueueResult): number {
  return result.count ?? result.data?.length ?? 0;
}

async function queueBody(due: QueueResult, overdue: QueueResult, fresh: QueueResult) {
  const overdueTotal = overdue.count ?? 0;
  return {
    due: await withAssignedProfiles(due.data ?? []),
    notContacted: await withAssignedProfiles(fresh.data ?? []),
    counts: {
      overdue: overdueTotal,
      dueToday: Math.max(total(due) - overdueTotal, 0),
      notContacted: total(fresh),
    },
    limit: FOLLOW_UP_LIMIT,
  };
}

export async function GET(req: NextRequest) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const scope = leadScopeFor(user);
  const window = resolveFollowUpWindow(req.nextUrl.searchParams, new Date());
  const results: QueueResult[] = await Promise.all([
    dueQuery(scope, window),
    overdueCount(scope, window),
    notContactedQuery(scope, window),
  ]);
  const failed = results.find((r) => r.error)?.error;
  if (failed) return NextResponse.json({ error: failed.message }, { status: 500 });

  const [due, overdue, fresh] = results;
  return NextResponse.json(await queueBody(due, overdue, fresh));
}
