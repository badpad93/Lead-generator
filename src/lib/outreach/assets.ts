import { createHash } from "node:crypto";
import { SIGNATURE_CONTENT_ID, templateAssets, type AssetKey, type TemplateKey } from "./templates";

/**
 * Apex founder outreach: the approved files and the checks every send runs.
 *
 * Each file is pinned by its exact byte size and SHA-256. A file that is
 * missing, unpinned, changed, the wrong type or too large holds the email
 * instead of being dropped, converted or replaced. The pins stay null until
 * the owner supplies the approved files, so nothing can send before then.
 */

export interface AssetSpec {
  key: AssetKey;
  /** The filename the reader sees. */
  filename: string;
  contentType: "application/pdf" | "image/png";
  /** Version label stored with every send that carries the file. */
  version: string;
  /** Exact size of the approved file, in bytes. */
  bytes: number | null;
  /** Lower-case hex SHA-256 of the approved file. */
  sha256: string | null;
  /** Inline images only. */
  contentId?: string;
  /** Owner hold: blocks every email that needs this file, even once pinned. */
  hold?: string;
}

export const ASSET_MANIFEST: Record<AssetKey, AssetSpec> = {
  signature: { key: "signature", filename: "James Padden Signature.png", contentType: "image/png", version: "v1", bytes: null, sha256: null, contentId: SIGNATURE_CONTENT_ID },
  program_booklet: { key: "program_booklet", filename: "Apex Program Booklet.pdf", contentType: "application/pdf", version: "v1", bytes: null, sha256: null },
  vendera_spec: { key: "vendera_spec", filename: "VendEra Spec Sheet.png", contentType: "image/png", version: "v1", bytes: null, sha256: null },
  umwsb_application: { key: "umwsb_application", filename: "UMWSB Financing Application.pdf", contentType: "application/pdf", version: "v1", bytes: null, sha256: null, hold: "Confirm the current blank lender-approved application: the supplied copy differs from the repository copy and answers the broker compensation question." },
};

/**
 * Raw bytes across one email's files. The provider's own cap applies after
 * base64 encoding, which adds about a third, so the raw total stays well
 * under it.
 */
export const MAX_TOTAL_ATTACHMENT_BYTES = 14 * 1024 * 1024;

export type AssetProblem =
  | { key: AssetKey; code: "owner_hold" | "missing" | "not_pinned" | "size_mismatch" | "checksum_mismatch" | "wrong_type" }
  | { key: null; code: "total_too_large" };

export interface OutreachAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
  contentId?: string;
}

export type AssetCheck =
  | { ok: true; attachments: OutreachAttachment[]; versions: Record<string, string>; totalBytes: number }
  | { ok: false; problems: AssetProblem[] };

function looksLike(contentType: AssetSpec["contentType"], bytes: Uint8Array): boolean {
  const starts = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (contentType === "application/pdf") return starts([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
  return starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); // PNG signature
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

type FileProblem = Exclude<AssetProblem, { key: null }>["code"];

/** Blocked by the manifest itself, before any bytes are read. */
function specProblem({ hold, bytes, sha256 }: AssetSpec): "owner_hold" | "not_pinned" | null {
  if (hold) return "owner_hold";
  return bytes && sha256 ? null : "not_pinned";
}

/** What is wrong with one file, or null when it is exactly the approved file. */
function fileProblem(spec: AssetSpec, bytes: Uint8Array | null | undefined): FileProblem | null {
  const blocked = specProblem(spec);
  if (blocked) return blocked;
  if (!bytes || bytes.length === 0) return "missing";
  if (bytes.length !== spec.bytes) return "size_mismatch";
  if (sha256Hex(bytes) !== spec.sha256) return "checksum_mismatch";
  return looksLike(spec.contentType, bytes) ? null : "wrong_type";
}

/**
 * Each email's own file blockers, from the manifest alone. One unavailable
 * file holds only the emails that carry it.
 */
export function templateFileBlockers(manifest: Record<AssetKey, AssetSpec> = ASSET_MANIFEST): Record<TemplateKey, AssetProblem[]> {
  const blockers = (template: TemplateKey) =>
    templateAssets(template).flatMap((key): AssetProblem[] => {
      const code = specProblem(manifest[key]);
      return code ? [{ key, code }] : [];
    });
  return { welcome: blockers("welcome"), meeting_confirmed: blockers("meeting_confirmed"), post_intro: blockers("post_intro") };
}

/**
 * Checks the files an email needs against the manifest. `loaded` holds the
 * bytes read from the approved store (null or absent when a read failed).
 */
export function checkAssets(
  template: TemplateKey,
  loaded: Partial<Record<AssetKey, Uint8Array | null>>,
  manifest: Record<AssetKey, AssetSpec> = ASSET_MANIFEST,
): AssetCheck {
  const keys = templateAssets(template);
  const problems: AssetProblem[] = keys.flatMap((key) => {
    const code = fileProblem(manifest[key], loaded[key]);
    return code ? [{ key, code }] : [];
  });
  if (problems.length) return { ok: false, problems };
  const attachments = keys.map((key) => toAttachment(manifest[key], loaded[key] as Uint8Array));
  const totalBytes = attachments.reduce((n, a) => n + a.content.length, 0);
  if (totalBytes > MAX_TOTAL_ATTACHMENT_BYTES) return { ok: false, problems: [{ key: null, code: "total_too_large" }] };
  const versions = Object.fromEntries(keys.map((key) => [key, `${manifest[key].version}:${String(manifest[key].sha256).slice(0, 12)}`]));
  return { ok: true, attachments, versions, totalBytes };
}

function toAttachment(spec: AssetSpec, bytes: Uint8Array): OutreachAttachment {
  const base = { filename: spec.filename, content: Buffer.from(bytes), contentType: spec.contentType };
  return spec.contentId ? { ...base, contentId: spec.contentId } : base;
}
