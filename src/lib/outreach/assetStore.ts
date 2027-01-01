import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { ASSET_MANIFEST, checkAssets, type AssetCheck, type AssetSpec } from "./assets";
import { templateAssets, type AssetKey, type TemplateKey } from "./templates";

/**
 * Reads the approved files from their private bucket. The repository is
 * public, so the files are never committed. An object's path contains its own
 * SHA-256, so a new file is always a new object and an approved one is never
 * silently replaced; checkAssets then verifies the bytes that came back.
 */
export const OUTREACH_ASSET_BUCKET = "outreach-assets";

export function assetObjectPath(spec: AssetSpec): string | null {
  if (!spec.sha256) return null;
  return `${spec.key}/${spec.version}/${spec.sha256}.${spec.contentType === "image/png" ? "png" : "pdf"}`;
}

async function readAsset(spec: AssetSpec): Promise<Uint8Array | null> {
  const path = spec.hold ? null : assetObjectPath(spec);
  if (!path) return null;
  const { data, error } = await supabaseAdmin.storage.from(OUTREACH_ASSET_BUCKET).download(path);
  return error ? null : new Uint8Array(await data.arrayBuffer());
}

/** Loads and verifies only the files this email carries. */
export async function loadTemplateAssets(
  template: TemplateKey,
  manifest: Record<AssetKey, AssetSpec> = ASSET_MANIFEST,
): Promise<AssetCheck> {
  const entries = await Promise.all(templateAssets(template).map(async (key) => [key, await readAsset(manifest[key])] as const));
  return checkAssets(template, Object.fromEntries(entries), manifest);
}
