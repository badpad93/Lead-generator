import { beforeEach, describe, expect, it, vi } from "vitest";
import { ASSET_MANIFEST, sha256Hex, type AssetSpec } from "./assets";
import type { AssetKey } from "./templates";

const objects = new Map<string, Uint8Array<ArrayBuffer>>();
const reads: string[] = [];
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    storage: {
      from: (bucket: string) => ({
        download: async (path: string) => {
          reads.push(`${bucket}/${path}`);
          const bytes = objects.get(path);
          return bytes ? { data: new Blob([bytes]), error: null } : { data: null, error: { message: "not found" } };
        },
      }),
    },
  },
}));
import { assetObjectPath, loadTemplateAssets } from "./assetStore";

const png = (fill: number) => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, fill]);
const pdf = Uint8Array.from(Buffer.from("%PDF-1.7 synthetic"));
const FILES = { signature: png(1), vendera_spec: png(2), program_booklet: pdf, umwsb_application: pdf };

function pin(key: AssetKey): AssetSpec {
  return { ...ASSET_MANIFEST[key], bytes: FILES[key].length, sha256: sha256Hex(FILES[key]) };
}
const manifest = { signature: pin("signature"), vendera_spec: pin("vendera_spec"), program_booklet: pin("program_booklet"), umwsb_application: pin("umwsb_application") };

beforeEach(() => {
  reads.length = 0;
  objects.clear();
  for (const key of Object.keys(FILES) as AssetKey[]) objects.set(String(assetObjectPath(manifest[key])), FILES[key]);
});

describe("approved file store", () => {
  it("reads only the files the email carries, from paths pinned by checksum", async () => {
    expect((await loadTemplateAssets("welcome", manifest)).ok).toBe(true);
    expect(reads).toEqual([`outreach-assets/signature/v1/${manifest.signature.sha256}.png`]);
  });
  it("never downloads the held bank application, and holds only its email", async () => {
    expect((await loadTemplateAssets("meeting_confirmed", manifest)).ok).toBe(true);
    expect((await loadTemplateAssets("post_intro", manifest)).ok).toBe(false);
    expect(reads.some((r) => r.includes("umwsb_application"))).toBe(false);
  });
  it("holds the email when the stored file is missing or was swapped", async () => {
    objects.set(String(assetObjectPath(manifest.signature)), png(9));
    expect(await loadTemplateAssets("welcome", manifest)).toEqual({ ok: false, problems: [{ key: "signature", code: "checksum_mismatch" }] });
    objects.clear();
    expect(await loadTemplateAssets("welcome", manifest)).toEqual({ ok: false, problems: [{ key: "signature", code: "missing" }] });
  });
  it("reads nothing with the shipped manifest until files are pinned", async () => {
    expect((await loadTemplateAssets("post_intro")).ok).toBe(false);
    expect(reads).toEqual([]);
  });
});
