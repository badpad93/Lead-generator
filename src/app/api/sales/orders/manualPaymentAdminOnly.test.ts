import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

/* Phase 0B — B1: the status route refuses manual payment confirmation from anyone but an administrator. */

const writes: Array<{ table: string; op: string }> = [];
const who = { role: "director_of_sales" };

vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "limit", "order"]) q[m] = () => q;
      for (const m of ["update", "insert", "delete", "upsert"]) q[m] = () => { writes.push({ table, op: m }); return q; };
      q.maybeSingle = async () => ({ data: null, error: null });
      q.single = async () => ({ data: null, error: null });
      return q;
    },
  },
}));
vi.mock("@/lib/salesAuth", () => ({
  getSalesUser: async () => ({ id: "U1", email: "staff@example.test", role: who.role }),
  isElevatedRole: (r: string) => ["admin", "director_of_sales", "market_leader"].includes(r),
}));
vi.mock("@/lib/sales/assertCanAccess", () => ({ assertCanAccess: async () => null }));

import { POST } from "./[id]/status/route";

const call = (action: string) =>
  POST(new NextRequest("https://x.test/api/sales/orders/O1/status", { method: "POST", body: JSON.stringify({ action }) }), {
    params: Promise.resolve({ id: "O1" }),
  });

beforeEach(() => { writes.length = 0; });

describe("manual payment confirmation (B1)", () => {
  it.each(["director_of_sales", "market_leader", "sales_manager", "sales"])("%s gets 403 and nothing is written", async (role) => {
    who.role = role;
    for (const action of ["mark_paid", "mark_deposit_paid"]) {
      const res = await call(action);
      expect(res.status).toBe(403);
      expect((await res.json()).error).toMatch(/administrator/i);
    }
    expect(writes).toEqual([]);
  });
});
