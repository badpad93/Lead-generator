import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { applyAllowed, legacyPathToMove, planRelocation, reviewRows } from "../../../scripts/phase0a/legacyDocumentRelocation.mjs";

/* Phase 0A — SEC-15 follow-up: the legacy-document relocation plan moves only private documents and deletes nothing. */

const PUB = "https://proj.supabase.co/storage/v1/object/public";

describe("legacyPathToMove", () => {
  it("selects private documents stored in the public bucket", () => {
    expect(legacyPathToMove(`${PUB}/documents/accounts/a1/contract.pdf`)).toBe("accounts/a1/contract.pdf");
    expect(legacyPathToMove(`${PUB}/documents/orders/ACME-1234-order.html`)).toBe("orders/ACME-1234-order.html");
    expect(legacyPathToMove(`${PUB}/documents/call-lists/leads/1-list.xlsx`)).toBe("call-lists/leads/1-list.xlsx");
    expect(legacyPathToMove(`${PUB}/documents/accounts/a%201/c.pdf`)).toBe("accounts/a 1/c.pdf");
  });

  it("leaves public listing images, other buckets, external links and new-style paths alone", () => {
    expect(legacyPathToMove(`${PUB}/documents/machine-listings/x/main.jpg`)).toBeNull();
    expect(legacyPathToMove(`${PUB}/sales-documents/orders/x.html`)).toBeNull();
    expect(legacyPathToMove("https://docs.google.com/spreadsheets/d/abc")).toBeNull();
    expect(legacyPathToMove("orders/x.html")).toBeNull();
    expect(legacyPathToMove(`${PUB}/documents/accounts/../machine-listings/x.jpg`)).toBeNull();
    expect(legacyPathToMove(null)).toBeNull();
  });
});

describe("planRelocation", () => {
  it("counts by table and prefix", () => {
    const { moves, counts } = planRelocation([
      { table: "sales_documents", column: "file_url", id: "1", value: `${PUB}/documents/accounts/a/c.pdf` },
      { table: "sales_documents", column: "file_url", id: "2", value: `${PUB}/documents/orders/o.html` },
      { table: "sales_documents", column: "file_url", id: "3", value: `${PUB}/documents/machine-listings/p.jpg` },
      { table: "sales_call_lists", column: "file_url", id: "4", value: `${PUB}/documents/call-lists/x.xlsx` },
    ]);
    expect(moves.map((m: { id: string }) => m.id)).toEqual(["1", "2", "4"]);
    expect(counts).toEqual({
      "sales_documents.file_url:accounts/": 1,
      "sales_documents.file_url:orders/": 1,
      "sales_call_lists.file_url:call-lists/": 1,
    });
  });
});

describe("script safety", () => {
  const src = readFileSync(join(process.cwd(), "scripts/phase0a/legacyDocumentRelocation.mjs"), "utf8");
  it("never deletes or removes storage objects or rows", () => {
    expect(src).not.toMatch(/\.remove\(|\.delete\(|\.move\(/);
  });
  it("is a dry run unless --apply is given, and re-points rows conditionally", () => {
    expect(src).toContain('process.argv.includes("--apply")');
    expect(src).toContain("if (!apply) return;");
    expect(src).toContain(".eq(m.column, m.oldValue)");
    expect(src).toContain("upsert: false");
  });
});

describe("B3: dry-run review only", () => {
  const src = readFileSync(join(process.cwd(), "scripts/phase0a/legacyDocumentRelocation.mjs"), "utf8");
  it("--apply is refused without the separate approval flag", () => {
    expect(applyAllowed(["node", "x", "--apply"], {})).toBe(false);
    expect(applyAllowed(["node", "x", "--apply"], { RELOCATION_APPLY_APPROVED: "true" })).toBe(false);
    expect(applyAllowed(["node", "x"], { RELOCATION_APPLY_APPROVED: "yes" })).toBe(false);
    expect(applyAllowed(["node", "x", "--apply"], { RELOCATION_APPLY_APPROVED: "yes" })).toBe(true);
  });

  it("the review file carries table, id and path only (no URLs or hosts)", () => {
    const { moves } = planRelocation([
      { table: "sales_documents", column: "file_url", id: "1", value: `${PUB}/documents/accounts/a/c.pdf` },
    ]);
    const rows = reviewRows(moves);
    expect(rows).toEqual([{ table: "sales_documents", column: "file_url", id: "1", path: "accounts/a/c.pdf", target_bucket: "sales-documents" }]);
    expect(JSON.stringify(rows)).not.toContain("http");
  });

  it("the review file is written owner-only and the refusal happens before any database access", () => {
    expect(src).toContain("mode: 0o600");
    const refuse = src.indexOf("--apply is not approved");
    expect(refuse).toBeGreaterThan(-1);
    expect(refuse).toBeLessThan(src.indexOf("createClient(url, key"));
  });
});
