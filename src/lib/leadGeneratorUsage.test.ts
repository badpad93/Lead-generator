import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: {} }));
import { aggregateUsage, countExpiredButActive } from "./leadGeneratorUsage";

describe("REV-01 Lead Generator usage", () => {
  it("counts runs, leads and failures per account", () => {
    const m = aggregateUsage([
      { created_by: "u1", lead_count: 20, status: "complete" },
      { created_by: "u1", lead_count: null, status: "failed" },
      { created_by: "u2", lead_count: 5, status: "complete" },
      { created_by: null, lead_count: 99, status: "complete" },
    ]);
    expect(m.get("u1")).toEqual({ runs: 2, leads: 20, failed: 1 });
    expect(m.get("u2")).toEqual({ runs: 1, leads: 5, failed: 0 });
    expect(m.size).toBe(2);
  });

  it("flags active subscriptions past their paid period without changing access", () => {
    const now = new Date("2026-12-26T00:00:00Z");
    expect(countExpiredButActive([
      { status: "active", current_period_end: "2026-11-01T00:00:00Z" },
      { status: "trialing", current_period_end: "2026-12-01T00:00:00Z" },
      { status: "active", current_period_end: "2027-01-10T00:00:00Z" },
      { status: "active", current_period_end: null },
      { status: "canceled", current_period_end: "2026-01-01T00:00:00Z" },
    ], now)).toBe(2);
  });
});
