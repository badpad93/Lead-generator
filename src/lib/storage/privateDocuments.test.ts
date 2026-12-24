import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NextRequest } from "next/server";
import { createSupabaseStub, type StubStore } from "@/lib/assistant/__testutils__/supabaseStub";
import type { SalesUser } from "@/lib/salesAuth";

/*
 * SEC-15 regression: private document buckets + signed URLs.
 * Storage is mocked; synthetic paths only.
 */
const store: StubStore = {};
const stub = createSupabaseStub(store, []);
const signCalls: Array<{ bucket: string; paths: string[]; ttl: number }> = [];
const failPaths = new Set<string>();
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: (t: string) => stub.from(t),
    storage: {
      from: (bucket: string) => ({
        createSignedUrls: async (paths: string[], ttl: number) => {
          signCalls.push({ bucket, paths, ttl });
          return {
            data: paths.map((p) =>
              failPaths.has(p)
                ? { path: p, signedUrl: "", error: "not found" }
                : { path: p, signedUrl: `https://signed.example.test/${bucket}/${p}?token=t`, error: null },
            ),
            error: null,
          };
        },
      }),
    },
  },
}));
const acting: { user: SalesUser | null } = { user: null };
vi.mock("@/lib/salesAuth", async () => {
  const roles = await import("@/lib/salesRoles");
  return { getSalesUser: async () => acting.user, isElevatedRole: roles.isElevatedRole };
});

import {
  parseStoredRef,
  storagePathFromRef,
  signStoredDocument,
  signNestedDocumentField,
  EMAIL_LINK_TTL_SECONDS,
} from "./privateDocuments";
import { GET as accountGet } from "@/app/api/sales/accounts/[id]/route";

const LEGACY = "https://proj.supabase.co/storage/v1/object/public/sales-documents/agreements/a1/Signed%20Copy.pdf";

beforeEach(() => {
  signCalls.length = 0;
  failPaths.clear();
  for (const k of Object.keys(store)) delete store[k];
});

describe("parseStoredRef", () => {
  it("derives the path from a legacy public URL", () => {
    expect(parseStoredRef(LEGACY, "sales-documents")).toEqual({
      kind: "storage",
      bucket: "sales-documents",
      path: "agreements/a1/Signed Copy.pdf",
    });
    expect(storagePathFromRef(LEGACY, "sales-documents")).toBe("agreements/a1/Signed Copy.pdf");
  });
  it("treats bare values as paths in the default bucket and keeps external URLs", () => {
    expect(parseStoredRef("orders/x.html", "sales-documents")).toEqual({ kind: "storage", bucket: "sales-documents", path: "orders/x.html" });
    expect(parseStoredRef("https://esign.example.test/doc/1", "sales-documents")).toEqual({ kind: "external", url: "https://esign.example.test/doc/1" });
    expect(parseStoredRef("", "sales-documents")).toBeNull();
  });
});

describe("signStoredDocument", () => {
  it("signs legacy public URLs and bare paths in private buckets", async () => {
    expect(await signStoredDocument(LEGACY)).toBe("https://signed.example.test/sales-documents/agreements/a1/Signed Copy.pdf?token=t");
    expect(await signStoredDocument("orders/x.html", EMAIL_LINK_TTL_SECONDS)).toContain("signed.example.test/sales-documents/orders/x.html");
    expect(signCalls[1].ttl).toBe(EMAIL_LINK_TTL_SECONDS);
  });
  it("leaves public-bucket and external refs unchanged", async () => {
    const photo = "https://proj.supabase.co/storage/v1/object/public/documents/machine-listings/u/p.webp";
    expect(await signStoredDocument(photo)).toBe(photo);
    expect(await signStoredDocument("https://app.example.test/location-agreement/tok")).toBe("https://app.example.test/location-agreement/tok");
    expect(signCalls).toHaveLength(0);
  });
  it("never falls back to the public form when signing fails", async () => {
    failPaths.add("agreements/a1/Signed Copy.pdf");
    expect(await signStoredDocument(LEGACY)).toBeNull();
  });
  it("signs nested child rows in one batch per bucket", async () => {
    const out = await signNestedDocumentField(
      [{ id: "c1", candidate_documents: [{ file_url: "candidates/c1/a.pdf" }, { file_url: LEGACY }] }, { id: "c2", candidate_documents: [] }],
      "candidate_documents",
      "file_url",
    );
    expect(out[0].candidate_documents[0].file_url).toContain("signed.example.test");
    expect(out[0].candidate_documents[1].file_url).toContain("signed.example.test");
    expect(signCalls.filter((c) => c.bucket === "sales-documents")).toHaveLength(1);
  });
});

describe("account detail API signs stored document refs", () => {
  it("returns signed URLs instead of public ones", async () => {
    acting.user = { id: "rep", email: "r@example.test", role: "sales" };
    store.sales_accounts = [{ id: "acct-1", business_name: "Synthetic Co" }];
    store.sales_leads = [];
    store.sales_deals = [];
    store.sales_orders = [];
    store.account_equipment = [];
    store.sales_documents = [{ id: "d1", account_id: "acct-1", file_url: LEGACY, created_at: "2026-01-01" }];
    const res = await accountGet(new NextRequest("http://localhost/api/sales/accounts/acct-1"), { params: Promise.resolve({ id: "acct-1" }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.documents[0].file_url).toContain("signed.example.test");
    expect(JSON.stringify(json)).not.toContain("/object/public/sales-documents/");
  });
});

/* -------- source guards (no DB needed) -------- */
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith(".test.ts") ? [p] : [];
  });
}

describe("SEC-15 source guards", () => {
  const files = walk(join(ROOT, "src"));
  it("no code requests a public URL for a private document bucket", () => {
    const offenders = files.filter((f) => {
      const src = readFileSync(f, "utf8");
      return /from\(\s*["'](sales-documents|document-templates)["']\s*\)\s*\.getPublicUrl/.test(src);
    });
    expect(offenders).toEqual([]);
  });
  it("contracts and lead lists are no longer uploaded to the public documents bucket", () => {
    for (const rel of ["src/app/sales/accounts/[id]/page.tsx", "src/app/sales/call-lists/page.tsx"]) {
      const src = readFileSync(join(ROOT, rel), "utf8");
      expect(src).not.toContain('from("documents")');
      expect(src).toContain('from("sales-documents")');
    }
    const send = readFileSync(join(ROOT, "src/app/api/sales/orders/[id]/send/route.ts"), "utf8");
    expect(send).not.toContain('from("documents")');
  });
  it("the migration makes the buckets private, drops anon reads and never deletes data", () => {
    const sql = readFileSync(join(ROOT, "supabase/migrations/20261101000500_sec15_private_document_buckets.sql"), "utf8");
    const code = sql.replace(/--.*$/gm, "");
    expect(code).toMatch(/UPDATE storage\.buckets SET public = false WHERE id = 'sales-documents'/);
    expect(code).toMatch(/UPDATE storage\.buckets SET public = false WHERE id = 'document-templates'/);
    for (const p of ["sales_documents_public_select", "doc_templates_public_select", "documents_public_select"]) {
      expect(code).toContain(`DROP POLICY IF EXISTS ${p} ON storage.objects`);
    }
    expect(code).not.toMatch(/TO anon/i);
    expect(code).not.toMatch(/\bDELETE\b|\bTRUNCATE\b|DROP TABLE/i);
    expect(code).not.toMatch(/public = true/);
  });
});
