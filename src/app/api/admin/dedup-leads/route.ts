import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getAdminUserId } from "@/lib/adminAuth";

export async function POST(req: NextRequest) {
  const adminId = await getAdminUserId(req);
  if (!adminId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // Find all business_names with more than one lead
  const { data: allLeads, error } = await supabaseAdmin
    .from("sales_leads")
    .select("id, business_name, created_at, status, assigned_to, account_id, email, phone")
    .order("created_at", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const groups = new Map<string, typeof allLeads>();
  for (const lead of allLeads || []) {
    const key = (lead.business_name || "").trim().toLowerCase();
    if (!key) continue;
    const group = groups.get(key) || [];
    group.push(lead);
    groups.set(key, group);
  }

  let deleted = 0;
  let reassigned = 0;
  const details: string[] = [];

  for (const [name, group] of groups) {
    if (group.length <= 1) continue;

    // Keep the lead with the most data, preferring qualified status and earliest creation
    const keep = group.sort((a, b) => {
      if (a.status === "qualified" && b.status !== "qualified") return -1;
      if (b.status === "qualified" && a.status !== "qualified") return 1;
      if (a.account_id && !b.account_id) return -1;
      if (b.account_id && !a.account_id) return 1;
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    })[0];

    const dupes = group.filter((l) => l.id !== keep.id);

    let mergedInGroup = 0;
    for (const dupe of dupes) {
      const outcome = await mergeDuplicate(keep.id, dupe.id, adminId);
      if (outcome === "missing_function") {
        // Migration not applied yet: refuse rather than fall back to the
        // old unsafe delete. The first merge attempt failed, so nothing
        // has been changed.
        return NextResponse.json(
          { error: "Duplicate merge is unavailable until the Phase 0A lead-merge migration is applied." },
          { status: 503 },
        );
      }
      if (outcome !== "ok") {
        details.push(`Could not merge ${dupe.id} (${name}); left unchanged: ${outcome}`);
        continue;
      }
      deleted++;
      mergedInGroup++;
    }
    if (mergedInGroup === 0) continue;

    reassigned++;
    details.push(`"${name}": kept ${keep.id}, merged ${mergedInGroup} duplicate(s)`);
  }

  return NextResponse.json({ deleted, groups_deduped: reassigned, details });
}

/**
 * TXN-03: one atomic, recoverable merge per duplicate. The DB function
 * repoints EVERY foreign key that references the lead (discovered from
 * the catalog, cascade tables included), stores a full snapshot of the
 * duplicate in sales_lead_merges, and only then removes the empty
 * duplicate row. Any failure rolls that merge back.
 */
async function mergeDuplicate(keepId: string, dupeId: string, adminId: string): Promise<string> {
  const { error } = await supabaseAdmin.rpc("merge_duplicate_sales_lead", {
    p_keep_id: keepId,
    p_dupe_id: dupeId,
    p_merged_by: adminId,
    p_notes: "admin dedup-leads",
  });
  if (!error) return "ok";
  return isMissingFunction(error) ? "missing_function" : error.message;
}

function isMissingFunction(err: { code?: string; message?: string }): boolean {
  if (err.code === "PGRST202" || err.code === "42883") return true;
  const msg = err.message || "";
  return msg.includes("merge_duplicate_sales_lead") && /not find|does not exist/i.test(msg);
}
