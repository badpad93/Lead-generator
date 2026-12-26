/**
 * Phase 0A — SEC-15 follow-up: plan / copy legacy private documents out of
 * the PUBLIC `documents` bucket into the PRIVATE `sales-documents` bucket.
 *
 * SAFE BY DEFAULT
 *   - Dry run unless --apply is passed: prints COUNTS only (no names, URLs
 *     or customer data).
 *   - --apply copies each file and then re-points its database row with a
 *     conditional update (only if the row still holds the old value).
 *   - NEVER deletes anything. Removing the public copies is a separate,
 *     owner-approved step after the copies are verified.
 *
 * Requires (owner runs it with production access, after approval):
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *
 *   node scripts/phase0a/legacyDocumentRelocation.mjs                       # dry run: counts
 *   node scripts/phase0a/legacyDocumentRelocation.mjs --report=review.json  # dry run + review file
 *   RELOCATION_APPLY_APPROVED=yes node scripts/phase0a/legacyDocumentRelocation.mjs --apply
 *
 * Owner decision B3 (Phase 0B): approved for DRY-RUN REVIEW ONLY. --apply
 * refuses to run unless RELOCATION_APPLY_APPROVED=yes is also set, which
 * requires a separate owner approval after the dry-run results are reviewed.
 * The review file lists table, row id and storage path for each document.
 * Paths can contain business names: keep the file private and never commit it.
 */

export const SOURCE_BUCKET = "documents";
export const TARGET_BUCKET = "sales-documents";
/** Private business documents that used to be written to the public bucket. */
export const PRIVATE_PREFIXES = ["accounts/", "orders/", "call-lists/"];
/** Tables/columns that stored those references. */
export const REFERENCE_COLUMNS = [
  { table: "sales_documents", column: "file_url" },
  { table: "sales_call_lists", column: "file_url" },
];

const STORAGE_URL_RE = /\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/?#]+)\/([^?#]+)/;

/**
 * Decide whether a stored value is a legacy private document in the public
 * bucket. Returns the bucket-relative path to move, or null.
 */
export function legacyPathToMove(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const v = value.trim();
  const m = STORAGE_URL_RE.exec(v);
  let bucket;
  let path;
  if (m) {
    bucket = decodeURIComponent(m[1]);
    path = decodeURIComponent(m[2]);
  } else if (/^https?:\/\//i.test(v)) {
    return null;
  } else {
    // Bare paths written before SEC-15 were relative to `documents`; paths
    // written after it are relative to `sales-documents` and are skipped
    // unless they carry an explicit legacy bucket prefix.
    return null;
  }
  if (bucket !== SOURCE_BUCKET) return null;
  if (path.includes("..")) return null;
  return PRIVATE_PREFIXES.some((p) => path.startsWith(p)) ? path : null;
}

/** Build the plan from rows: [{ table, column, id, value }] → moves + counts. */
export function planRelocation(rows) {
  const moves = [];
  const counts = {};
  for (const r of rows) {
    const path = legacyPathToMove(r.value);
    if (!path) continue;
    const prefix = PRIVATE_PREFIXES.find((p) => path.startsWith(p));
    const key = `${r.table}.${r.column}:${prefix}`;
    counts[key] = (counts[key] || 0) + 1;
    moves.push({ table: r.table, column: r.column, id: r.id, oldValue: r.value, path });
  }
  return { moves, counts };
}

function out(obj) {
  process.stdout.write(`${JSON.stringify(obj, null, 2)}\n`);
}

function fail(message, code = 1) {
  console.error(`${message} Nothing was changed.`);
  process.exit(code);
}

async function readRows(db) {
  const rows = [];
  for (const { table, column } of REFERENCE_COLUMNS) {
    const { data, error } = await db.from(table).select(`id, ${column}`).like(column, `%/object/public/${SOURCE_BUCKET}/%`);
    if (error) fail(`Could not read ${table}: ${error.message}.`);
    for (const row of data || []) rows.push({ table, column, id: row.id, value: row[column] });
  }
  return rows;
}

/** Copy one file to the private bucket, never overwriting. True when the private copy exists. */
async function copyOne(db, path) {
  const dl = await db.storage.from(SOURCE_BUCKET).download(path);
  if (dl.error || !dl.data) return false;
  const up = await db.storage.from(TARGET_BUCKET).upload(path, dl.data, { upsert: false, contentType: dl.data.type || undefined });
  return !up.error || /exists|duplicate/i.test(up.error.message);
}

/** Copy one file and re-point its row. Returns an outcome label. */
async function relocateOne(db, m) {
  if (!(await copyOne(db, m.path))) return "failed";
  const { error: updErr, count } = await db
    .from(m.table)
    .update({ [m.column]: m.path }, { count: "exact" })
    .eq("id", m.id)
    .eq(m.column, m.oldValue);
  if (updErr) return "failed";
  return count ? "repointed" : "unchanged";
}

/** --apply needs the separate approval flag; otherwise it is refused. */
export function applyAllowed(argv, env) {
  return argv.includes("--apply") && env.RELOCATION_APPLY_APPROVED === "yes";
}

/** Review rows for the dry-run file: no hosts, no URLs, no file contents. */
export function reviewRows(moves) {
  return moves.map((m) => ({ table: m.table, column: m.column, id: m.id, path: m.path, target_bucket: TARGET_BUCKET }));
}

async function writeReview(argv, moves) {
  const arg = argv.find((a) => a.startsWith("--report="));
  if (!arg) return;
  const { writeFile } = await import("node:fs/promises");
  await writeFile(arg.slice("--report=".length), `${JSON.stringify(reviewRows(moves), null, 2)}\n`, { mode: 0o600 });
}

async function main() {
  if (process.argv.includes("--apply") && !applyAllowed(process.argv, process.env)) {
    fail("--apply is not approved. Owner decision B3 allows a dry run only; set RELOCATION_APPLY_APPROVED=yes only after separate approval.", 3);
  }
  const apply = applyAllowed(process.argv, process.env);
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) fail("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.", 2);
  const { createClient } = await import("@supabase/supabase-js");
  const db = createClient(url, key, { auth: { persistSession: false } });

  const { moves, counts } = planRelocation(await readRows(db));
  out({ mode: apply ? "apply" : "dry-run", total: moves.length, counts });
  await writeReview(process.argv, moves);
  if (!apply) return;

  const result = { repointed: 0, unchanged: 0, failed: 0 };
  for (const m of moves) result[await relocateOne(db, m)]++;
  out({ ...result, note: "Public copies were NOT deleted. Verify, then remove them in a separate approved step." });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}
