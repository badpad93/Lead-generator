import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createFakeSupabase, type FakeCall } from "@/lib/testing/fakeSupabase";
import { maskAccountNumber, maskEmail, maskedPayoutIdentifier, maskSellerPayout } from "./maskPayout";

/*
 * Phase 0A, owner decision 1: full bank account / routing numbers never
 * appear in automated emails, notifications, logs or list APIs. They are
 * available only through the admin-only, audit-logged payout workflow.
 * All numbers below are synthetic.
 */

const ROUTING = "011000015";
const ACCOUNT = "000123456789";

const state = vi.hoisted(() => ({
  adminId: "admin-1" as string | null,
  resolver: (() => ({})) as (table: string, calls: FakeCall[]) => { data?: unknown; error?: unknown },
  queries: [] as Array<{ table: string; calls: FakeCall[] }>,
}));

vi.mock("@/lib/adminAuth", () => ({ getAdminUserId: async () => state.adminId }));
vi.mock("@/lib/supabaseAdmin", () => ({
  get supabaseAdmin() {
    const fake = createFakeSupabase((t, c) => state.resolver(t, c));
    return {
      from: (t: string) => {
        const q = fake.client.from(t);
        state.queries.push(q);
        return q;
      },
    };
  },
}));

const seller = {
  full_name: "Sam Seller",
  company_name: "Synthetic Vending LLC",
  email: "seller@example.test",
  payout_method: "ACH",
  payout_email: "sam@example.test",
  payout_bank_name: "Test Bank",
  payout_routing_number: ROUTING,
  payout_account_number: ACCOUNT,
  payout_notes: "acct ending 6789",
};

beforeEach(() => {
  state.adminId = "admin-1";
  state.queries = [];
  state.resolver = () => ({});
});

describe("masking helpers", () => {
  it("keeps at most the last four digits", () => {
    expect(maskAccountNumber(ACCOUNT)).toBe("••••6789");
    expect(maskAccountNumber("1234")).toBe("••••");
    expect(maskAccountNumber(null)).toBeNull();
    expect(maskEmail("sam@example.test")).toBe("s•••@example.test");
  });

  it("builds a one-line identifier without the routing number", () => {
    const id = maskedPayoutIdentifier({ method: "ACH", bankName: "Test Bank", accountNumber: ACCOUNT });
    expect(id).toBe("ACH · Test Bank · ••••6789");
    expect(id).not.toContain(ROUTING);
    expect(maskedPayoutIdentifier({})).toBeNull();
  });

  it("strips full numbers, payout email and notes from list records", () => {
    const out = maskSellerPayout(seller)!;
    const json = JSON.stringify(out);
    expect(json).not.toContain(ROUTING);
    expect(json).not.toContain(ACCOUNT);
    expect(json).not.toContain("sam@example.test");
    expect(json).not.toContain("acct ending");
    expect(out.payout_masked).toBe("ACH · Test Bank · ••••6789");
    expect(out.has_payout_details).toBe(true);
  });
});

describe("admin payout notification email", () => {
  it("contains reference, recipient, amount, status, masked account and workflow link only", async () => {
    const { renderMarketplacePayoutNotification } = await import("@/lib/marketplaceEmail");
    const { subject, html } = renderMarketplacePayoutNotification({
      purchaseId: "5f1c2d3e-0000-4000-8000-000000000001",
      listingTitle: "Office route",
      saleAmount: 1000,
      platformFee: 150,
      sellerPayout: 850,
      recipientBusinessName: "Synthetic Vending LLC",
      maskedAccount: maskedPayoutIdentifier({ method: "ACH", bankName: "Test Bank", accountNumber: ACCOUNT }),
      payoutStatus: "Pending (not yet paid)",
    });
    const all = subject + html;
    expect(all).not.toContain(ROUTING);
    expect(all).not.toContain(ACCOUNT);
    expect(html).toContain("MP-5F1C2D3E");
    expect(html).toContain("Synthetic Vending LLC");
    expect(html).toContain("$850.00");
    expect(html).toContain("Pending (not yet paid)");
    expect(html).toContain("••••6789");
    expect(html).toContain("/admin/marketplace/sale-payouts?purchase=5f1c2d3e-0000-4000-8000-000000000001");
  });

  it("escapes seller-controlled text", async () => {
    const { renderMarketplacePayoutNotification } = await import("@/lib/marketplaceEmail");
    const { html } = renderMarketplacePayoutNotification({
      purchaseId: "p1", listingTitle: "<script>x</script>", saleAmount: 1, platformFee: 0, sellerPayout: 1,
      recipientBusinessName: "A & B", maskedAccount: null, payoutStatus: "Pending",
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("A &amp; B");
  });

  it("the notification signature no longer accepts full bank numbers", () => {
    const src = readFileSync(join(process.cwd(), "src/lib/marketplaceEmail.ts"), "utf8");
    expect(src).not.toMatch(/RoutingNumber|AccountNumber|routing_number|account_number/);
  });
});

describe("no email, notification or log statement carries full bank numbers", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) return walk(p);
      return /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : [];
    });
  const files = walk(join(process.cwd(), "src"));
  const BANK = /routing_number|account_number|RoutingNumber|AccountNumber/;

  it("files that send email do not reference full bank number fields", () => {
    const offenders = files.filter((f) => {
      const src = readFileSync(f, "utf8");
      return /emails\.send\(/.test(src) && BANK.test(src);
    });
    expect(offenders.map((f) => f.replace(process.cwd() + "/", ""))).toEqual([]);
  });

  it("no console or ops-alert statement logs a bank number field", () => {
    const offenders = files.filter((f) =>
      readFileSync(f, "utf8").split("\n").some((l) => /console\.\w+\(|reportError\(/.test(l) && BANK.test(l)),
    );
    expect(offenders).toEqual([]);
  });
});

describe("GET /api/admin/payouts (list)", () => {
  it("returns masked seller payout info only", async () => {
    state.resolver = () => ({ data: [{ id: "p1", amount: 100, seller }] });
    const { GET } = await import("@/app/api/admin/payouts/route");
    const res = await GET(new NextRequest("http://localhost/api/admin/payouts"));
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toContain(ROUTING);
    expect(text).not.toContain(ACCOUNT);
    expect(text).toContain("••••6789");
  });
});

describe("GET /api/admin/payouts/[id]/bank-info (authenticated workflow)", () => {
  const call = async () => {
    const { GET } = await import("@/app/api/admin/payouts/[id]/bank-info/route");
    return GET(new NextRequest("http://localhost/api/admin/payouts/p1/bank-info"), { params: Promise.resolve({ id: "p1" }) });
  };

  it("refuses non-admins without touching the database", async () => {
    state.adminId = null;
    const res = await call();
    expect(res.status).toBe(403);
    expect(state.queries).toHaveLength(0);
  });

  it("records the reveal in audit_logs, then returns the details", async () => {
    state.resolver = (t) => {
      if (t === "user_listing_purchases") return { data: { id: "p1", seller_id: "s1" } };
      if (t === "profiles") return { data: seller };
      return {};
    };
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.payout_details.payout_account_number).toBe(ACCOUNT);
    const audit = state.queries.find((q) => q.table === "audit_logs");
    expect(audit).toBeTruthy();
    const row = audit!.calls.find((c) => c.method === "insert")!.args[0] as Record<string, unknown>;
    expect(row).toMatchObject({ actor_id: "admin-1", action: "payout_bank_details_revealed", entity_id: "p1" });
    expect(JSON.stringify(row)).not.toContain(ACCOUNT);
  });

  it("returns no details when the reveal cannot be recorded", async () => {
    state.resolver = (t) => {
      if (t === "user_listing_purchases") return { data: { id: "p1", seller_id: "s1" } };
      if (t === "profiles") return { data: seller };
      if (t === "audit_logs") return { error: { message: "down" } };
      return {};
    };
    const res = await call();
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain(ACCOUNT);
  });

  it("404s an unknown purchase", async () => {
    state.resolver = () => ({ data: null });
    expect((await call()).status).toBe(404);
  });
});
