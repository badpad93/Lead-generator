import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * SEC-15 — private business documents (contracts, receipts, order PDFs,
 * proposals, agreements, candidate / employee documents).
 *
 * These live in the `sales-documents` bucket (and onboarding templates in
 * `document-templates`), which migration 20261101000500 makes PRIVATE.
 * Nothing should hand out a permanent public URL for them any more:
 *
 *   - writers persist the bucket-relative storage PATH;
 *   - readers (authorized server routes) turn the stored value into a
 *     short-lived signed URL at request time with signStoredDocument();
 *   - a link emailed to a customer uses a longer-lived signed URL
 *     (EMAIL_LINK_TTL_SECONDS).
 *
 * Rows written before this change hold a full public URL
 * (…/storage/v1/object/public/<bucket>/<path>). storagePathFromRef() derives
 * the path from that, so legacy rows keep working after the bucket goes
 * private. External URLs (e-sign providers, app pages) pass through as-is.
 * The `documents` bucket stays public (it also serves listing photos and
 * product images); legacy refs into it are returned unchanged.
 */

export const SALES_DOCS_BUCKET = "sales-documents";
export const DOC_TEMPLATES_BUCKET = "document-templates";
export const PRIVATE_DOCUMENT_BUCKETS = [SALES_DOCS_BUCKET, DOC_TEMPLATES_BUCKET] as const;
export type PrivateDocumentBucket = (typeof PRIVATE_DOCUMENT_BUCKETS)[number];

/** In-app viewing: the page that fetched the row renders the link. */
export const VIEW_LINK_TTL_SECONDS = 60 * 60;
/** Links placed in customer emails. */
export const EMAIL_LINK_TTL_SECONDS = 7 * 24 * 60 * 60;

const STORAGE_URL_RE = /\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/?#]+)\/([^?#]+)/;

export type StoredRef =
  | { kind: "storage"; bucket: string; path: string }
  | { kind: "external"; url: string };

/**
 * Classify a stored document reference.
 *   - Supabase storage URL → { storage, bucket, path } (path URL-decoded)
 *   - other http(s) URL    → { external }
 *   - bare path            → { storage, defaultBucket, path }
 */
export function parseStoredRef(value: string | null | undefined, defaultBucket: string): StoredRef | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  const m = STORAGE_URL_RE.exec(v);
  if (m) {
    return { kind: "storage", bucket: decodeURIComponent(m[1]), path: decodeURIComponent(m[2]) };
  }
  if (/^https?:\/\//i.test(v)) return { kind: "external", url: v };
  return { kind: "storage", bucket: defaultBucket, path: v.replace(/^\/+/, "") };
}

/** The bucket-relative path of a stored ref in `bucket`, or null. */
export function storagePathFromRef(value: string | null | undefined, bucket: string): string | null {
  const ref = parseStoredRef(value, bucket);
  return ref?.kind === "storage" && ref.bucket === bucket ? ref.path : null;
}

function isPrivateBucket(bucket: string): bucket is PrivateDocumentBucket {
  return (PRIVATE_DOCUMENT_BUCKETS as readonly string[]).includes(bucket);
}

/**
 * Turn a stored reference into a URL the caller may open now.
 * Private-bucket refs → signed URL (null if signing fails, never the
 * public form). Public-bucket and external refs are returned unchanged.
 */
export async function signStoredDocument(
  value: string | null | undefined,
  ttlSeconds: number = VIEW_LINK_TTL_SECONDS,
  defaultBucket: string = SALES_DOCS_BUCKET,
): Promise<string | null> {
  if (!value || !value.trim()) return null;
  const [row] = await signDocumentField([{ ref: value as string | null }], "ref", ttlSeconds, defaultBucket);
  return row.ref;
}

async function signPaths(bucket: PrivateDocumentBucket, paths: string[], ttlSeconds: number) {
  const out = new Map<string, string>();
  if (paths.length === 0) return out;
  const { data } = await supabaseAdmin.storage.from(bucket).createSignedUrls(paths, ttlSeconds);
  for (const item of data ?? []) {
    if (item.path && item.signedUrl && !item.error) out.set(item.path, item.signedUrl);
  }
  return out;
}

/**
 * Sign `field` on every row (returns copies), batching one storage call per
 * bucket. Private refs that cannot be signed become null — never the
 * public form. Rows without a value are untouched.
 */
export async function signDocumentField<T extends object>(
  rows: T[] | null | undefined,
  field: keyof T & string,
  ttlSeconds: number = VIEW_LINK_TTL_SECONDS,
  defaultBucket: string = SALES_DOCS_BUCKET,
): Promise<T[]> {
  const list = rows ?? [];
  const refs = list.map((row) => {
    const raw = (row as Record<string, unknown>)[field];
    return typeof raw === "string" ? parseStoredRef(raw, defaultBucket) : null;
  });
  const signed = new Map<string, Map<string, string>>();
  for (const bucket of PRIVATE_DOCUMENT_BUCKETS) {
    const paths = refs.flatMap((r) => (r?.kind === "storage" && r.bucket === bucket ? [r.path] : []));
    signed.set(bucket, await signPaths(bucket, Array.from(new Set(paths)), ttlSeconds));
  }
  return list.map((row, i) => {
    const ref = refs[i];
    if (!ref || ref.kind !== "storage" || !isPrivateBucket(ref.bucket)) return row;
    return { ...row, [field]: signed.get(ref.bucket)?.get(ref.path) ?? null };
  });
}

/** Sign `field` on a nested array (e.g. candidate.candidate_documents) for each parent row. */
export async function signNestedDocumentField<P extends object>(
  parents: P[] | null | undefined,
  childKey: keyof P & string,
  field: string,
  ttlSeconds: number = VIEW_LINK_TTL_SECONDS,
): Promise<P[]> {
  const list = parents ?? [];
  const children = list.flatMap((p, pi) => {
    const arr = (p as Record<string, unknown>)[childKey];
    return Array.isArray(arr) ? arr.map((c, ci) => ({ pi, ci, c: c as Record<string, unknown> })) : [];
  });
  const signedChildren = await signDocumentField(children.map((x) => x.c), field, ttlSeconds);
  const copies = list.map((p) => {
    const arr = (p as Record<string, unknown>)[childKey];
    return Array.isArray(arr) ? { ...p, [childKey]: [...arr] } : p;
  });
  children.forEach((x, k) => {
    ((copies[x.pi] as Record<string, unknown>)[childKey] as unknown[])[x.ci] = signedChildren[k];
  });
  return copies;
}

/** Sign several fields on one row (returns a copy). */
export async function signDocumentFields<T extends object>(
  row: T,
  fields: Array<keyof T & string>,
  ttlSeconds: number = VIEW_LINK_TTL_SECONDS,
): Promise<T> {
  const [signed] = await fields.reduce<Promise<T[]>>(
    async (acc, f) => signDocumentField(await acc, f, ttlSeconds),
    Promise.resolve([row]),
  );
  return signed;
}
