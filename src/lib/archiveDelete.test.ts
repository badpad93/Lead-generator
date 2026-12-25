import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/* Phase 0A — TXN-03: financial records are archived before they are deleted; never hard-deleted directly. */

const state = vi.hoisted(() => ({
  rpc: { data: null as unknown, error: null as null | { code?: string; message: string } },
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  directDeletes: 0,
}));

vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      state.rpcCalls.push({ fn, args });
      return state.rpc;
    },
    from: () => ({ delete: () => { state.directDeletes++; return { eq: async () => ({}) }; } }),
  },
}));

beforeEach(() => {
  state.rpc = { data: "archive-1", error: null };
  state.rpcCalls = [];
  state.directDeletes = 0;
});

describe("archiveAndDelete", () => {
  it("calls the archive function with table, id, actor and reason", async () => {
    const { archiveAndDelete } = await import("./archiveDelete");
    const r = await archiveAndDelete("sales_orders", "o1", "u1", "draft cleanup");
    expect(r).toEqual({ ok: true, archiveId: "archive-1" });
    expect(state.rpcCalls).toEqual([
      { fn: "archive_and_delete_record", args: { p_table: "sales_orders", p_id: "o1", p_actor: "u1", p_reason: "draft cleanup" } },
    ]);
  });

  it("returns 503 and never falls back to a plain delete when the migration is missing", async () => {
    const { archiveAndDelete } = await import("./archiveDelete");
    for (const code of ["PGRST202", "42883"]) {
      state.rpc = { data: null, error: { code, message: "function does not exist" } };
      const r = await archiveAndDelete("time_entries", "t1", "u1", "x");
      expect(r).toMatchObject({ ok: false, status: 503 });
    }
    expect(state.directDeletes).toBe(0);
  });

  it("maps a missing record to 404 and other failures to 500 without leaking DB messages", async () => {
    const { archiveAndDelete } = await import("./archiveDelete");
    state.rpc = { data: null, error: null };
    expect(await archiveAndDelete("order_items", "i1", "u1", "x")).toMatchObject({ ok: false, status: 404 });
    state.rpc = { data: null, error: { code: "XX000", message: "secret internal detail" } };
    const r = await archiveAndDelete("order_items", "i1", "u1", "x");
    expect(r).toMatchObject({ ok: false, status: 500 });
    expect(JSON.stringify(r)).not.toContain("secret internal detail");
  });
});

describe("no route hard-deletes financial records directly", () => {
  const FINANCIAL = [
    "sales_orders", "order_items", "time_entries", "commission_rules", "invoices", "payments",
    "marketplace_payouts", "operator_invoices", "user_listing_purchases", "lead_purchases",
    "machine_listing_purchases", "smart_cooler_purchases", "coffee_orders", "payroll_runs",
  ];
  /** Reviewed exceptions: each removes a row created moments earlier in the same request. */
  const ALLOWED: Record<string, string> = {
    "src/app/api/sales/agreements/[id]/create-order/route.ts|sales_orders":
      "rolls back the order it just inserted when copying line items fails",
    "src/app/api/coffee/checkout/route.ts|coffee_order_items":
      "regenerates line items of the caller's own unpaid pending order on checkout retry",
  };
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) return walk(p);
      return f.endsWith(".ts") && !f.endsWith(".test.ts") ? [p] : [];
    });

  it("only the reviewed exceptions remain", () => {
    const root = process.cwd();
    const found: string[] = [];
    for (const file of walk(join(root, "src/app/api"))) {
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(/from\("([a-z_]+)"\)\s*\.delete\(\)/g)) {
        if (FINANCIAL.includes(m[1]) || m[1] === "coffee_order_items") found.push(`${file.replace(root + "/", "")}|${m[1]}`);
      }
    }
    expect(found.filter((k) => !(k in ALLOWED))).toEqual([]);
  });
});
