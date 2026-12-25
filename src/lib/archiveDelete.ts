import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * Phase 0A — TXN-03: recoverable deletes for financial records.
 *
 * Calls the `archive_and_delete_record` database function, which in one
 * transaction snapshots the record and everything its delete would cascade
 * to or null out into `deleted_record_archive`, then deletes it. There is
 * deliberately NO fallback to a plain delete: if the function is not
 * installed yet the caller gets a 503 and nothing is removed.
 */
export type ArchivableTable = "sales_orders" | "order_items" | "time_entries" | "commission_rules";

export type ArchiveDeleteResult =
  | { ok: true; archiveId: string }
  | { ok: false; status: 404 | 500 | 503; error: string };

const MISSING_FUNCTION_CODES = new Set(["PGRST202", "42883"]);

export async function archiveAndDelete(
  table: ArchivableTable,
  id: string,
  actorId: string | null,
  reason: string,
): Promise<ArchiveDeleteResult> {
  const { data, error } = await supabaseAdmin.rpc("archive_and_delete_record", {
    p_table: table,
    p_id: id,
    p_actor: actorId,
    p_reason: reason,
  });
  if (error) {
    const code = (error as { code?: string }).code ?? "";
    if (MISSING_FUNCTION_CODES.has(code)) {
      return { ok: false, status: 503, error: "Deleting is unavailable until the Phase 0A database update is applied. Nothing was deleted." };
    }
    return { ok: false, status: 500, error: "Delete failed. Nothing was deleted." };
  }
  if (!data) return { ok: false, status: 404, error: "Not found" };
  return { ok: true, archiveId: String(data) };
}
