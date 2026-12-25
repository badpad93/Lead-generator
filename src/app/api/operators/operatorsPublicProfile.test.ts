import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NextRequest } from "next/server";
import { createFakeSupabase, hasCall, type FakeResolver } from "@/lib/testing/fakeSupabase";
import {
  PUBLIC_PROFILE_COLUMNS,
  isSensitiveProfileColumn,
  pickPublicProfile,
  publicOperatorProfile,
} from "@/lib/publicProfileShape";

/*
 * SEC-03 regression: public operator endpoints must never return seller
 * payout / bank columns (migration 079) or payment-provider IDs.
 * All data below is synthetic.
 */

const SYNTHETIC_SECRETS = {
  payout_method: "bank",
  payout_email: "payout@example.test",
  payout_bank_name: "Synthetic Bank",
  payout_routing_number: "000000000",
  payout_account_number: "1111222233334444",
  payout_notes: "synthetic note",
  stripe_customer_id: "cus_synthetic",
  stripe_subscription_id: "sub_synthetic",
  qb_customer_id: "qb_synthetic",
  digest_opt_in: true,
  notification_preferences: { sms: true },
  coffee_access_enabled: true,
  locator_status: "approved",
};

function operatorRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    role: "operator",
    full_name: "Test Operator",
    company_name: "Test Vending Co",
    email: "op@example.test",
    phone: "555-0100",
    website: "https://example.test",
    bio: "bio",
    address: "1 Test St",
    city: "Testville",
    state: "TX",
    zip: "00000",
    verified: true,
    rating: 4.5,
    review_count: 3,
    featured: false,
    created_at: "2026-01-01T00:00:00Z",
    ...SYNTHETIC_SECRETS,
    ...overrides,
  };
}

function assertNoSensitive(obj: unknown) {
  const json = JSON.stringify(obj);
  for (const key of Object.keys(SYNTHETIC_SECRETS)) {
    expect(json).not.toContain(`"${key}"`);
  }
  expect(json).not.toContain("1111222233334444");
  expect(json).not.toContain("000000000\"");
}

let resolver: FakeResolver = () => ({ data: null });
const fake = createFakeSupabase((t, c) => resolver(t, c));
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { from: (t: string) => fake.client.from(t) } }));

import { GET as listOperators } from "./route";
import { GET as getOperator } from "./[id]/route";

beforeEach(() => {
  fake.queries.length = 0;
});

describe("publicProfileShape", () => {
  it("allowlist contains no sensitive columns", () => {
    for (const col of PUBLIC_PROFILE_COLUMNS) {
      expect(isSensitiveProfileColumn(col)).toBe(false);
    }
    for (const col of ["payout_routing_number", "payout_account_number", "payout_bank_name", "stripe_customer_id", "qb_customer_id"]) {
      expect(isSensitiveProfileColumn(col)).toBe(true);
    }
  });

  it("pickPublicProfile strips payout, bank and Stripe fields", () => {
    const out = pickPublicProfile(operatorRow());
    assertNoSensitive(out);
    expect(out?.city).toBe("Testville");
  });

  it("featured operator keeps public contact fields but no payout fields", () => {
    const out = publicOperatorProfile(operatorRow({ featured: true }));
    expect(out?.featured).toBe(true);
    expect(out?.full_name).toBe("Test Operator");
    expect(out?.phone).toBe("555-0100");
    assertNoSensitive(out);
  });

  it("non-featured operator is anonymised and has no payout fields", () => {
    const out = publicOperatorProfile(operatorRow());
    expect(out?.full_name).toBe("Operator");
    expect(out?.email).toBeNull();
    expect(out?.phone).toBeNull();
    expect(out?.address).toBeNull();
    assertNoSensitive(out);
  });
});

describe("GET /api/operators/[id] (anonymous)", () => {
  it("never returns payout/bank fields, even if the DB row contains them", async () => {
    resolver = (table) => {
      if (table === "profiles") return { data: operatorRow({ featured: true }) };
      return { data: [], count: 0 };
    };
    const res = await getOperator(new NextRequest("http://localhost/api/operators/x"), {
      params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000001" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    assertNoSensitive(body);
    expect(body.profile.full_name).toBe("Test Operator");

    const profileQuery = fake.queries.find((q) => q.table === "profiles")!;
    const select = profileQuery.calls.find((c) => c.method === "select")!;
    expect(select.args[0]).not.toBe("*");
    expect(String(select.args[0])).not.toMatch(/payout|stripe|routing|account_number/);
  });

  it("anonymises non-featured operators", async () => {
    resolver = (table) => (table === "profiles" ? { data: operatorRow() } : { data: [], count: 0 });
    const res = await getOperator(new NextRequest("http://localhost/api/operators/x"), {
      params: Promise.resolve({ id: "x" }),
    });
    const body = await res.json();
    expect(body.profile.full_name).toBe("Operator");
    expect(body.profile.phone).toBeNull();
    assertNoSensitive(body);
  });
});

describe("GET /api/operators (anonymous)", () => {
  it("profiles mode returns only allowlisted fields", async () => {
    resolver = (table) =>
      table === "profiles"
        ? { data: [operatorRow({ featured: true }), operatorRow({ id: "2" })], count: 2 }
        : { data: [] };
    const res = await listOperators(new NextRequest("http://localhost/api/operators?mode=profiles"));
    const body = await res.json();
    expect(body.operators).toHaveLength(2);
    assertNoSensitive(body);
    const q = fake.queries.find((x) => x.table === "profiles")!;
    expect(hasCall(q.calls, "select", "*")).toBe(false);
  });

  it("listings mode strips sensitive profile fields from the join", async () => {
    resolver = (table) =>
      table === "operator_listings"
        ? { data: [{ id: "l1", title: "Listing", profiles: operatorRow({ featured: true }) }], count: 1 }
        : { data: [] };
    const res = await listOperators(new NextRequest("http://localhost/api/operators"));
    const body = await res.json();
    expect(body.listings[0].profiles.full_name).toBe("Test Operator");
    assertNoSensitive(body);
  });
});

describe("no public API route selects payout columns from profiles", () => {
  const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
  const API = join(ROOT, "src/app/api");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name === "route.ts") files.push(p);
    }
  };
  walk(API);

  it("only admin-guarded routes reference payout bank columns", () => {
    const offenders = files.filter((f) => {
      const src = readFileSync(f, "utf8");
      if (!/payout_(routing|account)_number|payout_bank_name/.test(src)) return false;
      // Owner self-service profile endpoint and admin-guarded routes are allowed.
      if (f.endsWith(join("auth", "me", "route.ts"))) return false;
      return !src.includes("getAdminUserId");
    });
    expect(offenders.map((f) => f.slice(ROOT.length))).toEqual([]);
  });

  it("operators routes do not select * from profiles", () => {
    for (const rel of ["src/app/api/operators/route.ts", "src/app/api/operators/[id]/route.ts"]) {
      const src = readFileSync(join(ROOT, rel), "utf8");
      expect(src).not.toMatch(/from\("profiles"\)\s*\.select\("\*"/);
    }
  });
});
