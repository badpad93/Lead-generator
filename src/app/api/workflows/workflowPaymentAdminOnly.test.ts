import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/* Phase 0B — B1: manual "paid"/"partial" on a workflow is administrator-only. Synthetic data. */

const writes: string[] = [];
const who = { role: "director_of_sales" };

vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq"]) q[m] = () => q;
      q.update = () => { writes.push(table); return q; };
      q.maybeSingle = async () => ({ data: { id: "W1", payment_status: "unpaid", version: 1, total_due_cents: 1000, deposit_paid_cents: 0 } });
      q.single = async () => ({ data: { id: "W1" }, error: null });
      return q;
    },
  },
}));
vi.mock("@/lib/workflows/permissions", () => ({
  getWorkflowActor: async () => ({ id: "U1", role: who.role }),
  hasPermission: (actor: { role: string }) => ["admin", "director_of_sales", "market_leader"].includes(actor.role),
}));
vi.mock("@/lib/workflows/service", () => ({
  recordEvent: async () => { writes.push("workflow_events"); },
  recomputeWorkflowRollup: async () => {},
}));

import { PATCH } from "./[id]/payment-status/route";

const call = (payment_status: string) =>
  PATCH(new NextRequest("https://x.test/api/workflows/W1/payment-status", {
    method: "PATCH", body: JSON.stringify({ payment_status, reason: "synthetic" }),
  }), { params: Promise.resolve({ id: "W1" }) });

beforeEach(() => { writes.length = 0; });

describe("workflow manual payment status (B1)", () => {
  it.each(["director_of_sales", "market_leader"])("%s cannot set paid or partial; nothing is written", async (role) => {
    who.role = role;
    for (const s of ["paid", "partial"]) {
      const res = await call(s);
      expect(res.status).toBe(403);
      expect((await res.json()).error).toMatch(/administrator/i);
    }
    expect(writes).toEqual([]);
  });

  it("non-admin leadership can still set statuses that do not claim money was received", async () => {
    who.role = "director_of_sales";
    expect((await call("refunded")).status).toBe(200);
    expect(writes).toContain("workflows");
  });

  it("an administrator can confirm, and the change is recorded as an event", async () => {
    who.role = "admin";
    expect((await call("paid")).status).toBe(200);
    expect(writes).toEqual(["workflows", "workflow_events"]);
  });
});

describe("B1 in the workflow screens", () => {
  it("the row quick action and the detail selector use the administrator rule", () => {
    const list = readFileSync(join(process.cwd(), "src/app/sales/workflows/page.tsx"), "utf8");
    expect(list).toContain("const canOverride = canConfirmManualPayment(userRole)");
    const detail = readFileSync(join(process.cwd(), "src/app/sales/workflows/[id]/page.tsx"), "utf8");
    expect(detail).toContain("paymentOverrideOptions(canConfirmPayment)");
    expect(detail).toContain('all.filter(([v]) => v !== "partial" && v !== "paid")');
  });

  it("no client page imports the server-side audit module (it pulls in the service-role client)", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const n of readdirSync(dir)) {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!p.endsWith(".tsx")) continue;
        const src = readFileSync(p, "utf8");
        if (src.startsWith('"use client"') && src.includes("orders/manualPaymentAudit")) offenders.push(p);
      }
    };
    walk(join(process.cwd(), "src/app"));
    expect(offenders).toEqual([]);
  });

  it("the policy module has no imports", () => {
    expect(readFileSync(join(process.cwd(), "src/lib/orders/manualPaymentPolicy.ts"), "utf8")).not.toMatch(/^import /m);
  });
});
