import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

/* Phase 0A — TXN-03: dedup must merge atomically via the DB function and never hard-delete directly. */

const state = vi.hoisted(() => ({
  leads: [] as Array<Record<string, unknown>>,
  rpcCalls: [] as Array<Record<string, unknown>>,
  rpcError: null as null | { code?: string; message: string },
  directWrites: 0,
}));

vi.mock("@/lib/adminAuth", () => ({ getAdminUserId: async () => "admin-1" }));
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({ order: async () => ({ data: state.leads, error: null }) }),
      update: () => { state.directWrites++; return { eq: async () => ({}) }; },
      delete: () => { state.directWrites++; return { eq: async () => ({}) }; },
    }),
    rpc: async (_fn: string, args: Record<string, unknown>) => {
      state.rpcCalls.push(args);
      return { error: state.rpcError };
    },
  },
}));

const req = () => new NextRequest("http://localhost/api/admin/dedup-leads", { method: "POST" });

beforeEach(() => {
  state.leads = [
    { id: "keep", business_name: "Acme", status: "qualified", created_at: "2026-01-02", account_id: null },
    { id: "d1", business_name: "acme ", status: "new", created_at: "2026-01-01", account_id: null },
    { id: "d2", business_name: "ACME", status: "new", created_at: "2026-01-03", account_id: null },
    { id: "solo", business_name: "Other", status: "new", created_at: "2026-01-01", account_id: null },
  ];
  state.rpcCalls = [];
  state.rpcError = null;
  state.directWrites = 0;
});

describe("POST /api/admin/dedup-leads (TXN-03)", () => {
  it("merges each duplicate through the atomic DB function and never writes tables directly", async () => {
    const { POST } = await import("./route");
    const res = await POST(req());
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(state.rpcCalls.map((c) => c.p_dupe_id).sort()).toEqual(["d1", "d2"]);
    expect(state.rpcCalls.every((c) => c.p_keep_id === "keep" && c.p_merged_by === "admin-1")).toBe(true);
    expect(state.directWrites).toBe(0);
    expect(body.deleted).toBe(2);
  });

  it("refuses (503) without falling back to deletes when the migration is not applied", async () => {
    state.rpcError = { code: "PGRST202", message: "Could not find the function public.merge_duplicate_sales_lead" };
    const { POST } = await import("./route");
    const res = await POST(req());
    expect(res.status).toBe(503);
    expect(state.directWrites).toBe(0);
  });

  it("leaves a duplicate unchanged and reports it when its merge fails", async () => {
    state.rpcError = { code: "23503", message: "synthetic failure" };
    const { POST } = await import("./route");
    const body = await (await POST(req())).json();
    expect(body.deleted).toBe(0);
    expect(body.groups_deduped).toBe(0);
    expect(body.details.join(" ")).toMatch(/left unchanged/);
  });
});
