import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({ admin: null as string | null, reads: 0, fail: false }));

vi.mock("@/lib/adminAuth", () => ({ getAdminUserId: async () => state.admin }));
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/agreements/countersignQueue", () => ({
  loadCountersignQueues: async () => {
    state.reads += 1;
    if (state.fail) throw new Error("countersign queue: coffee_supply count failed");
    return [{ key: "coffee_supply", label: "Coffee supply agreements", href: "/admin/coffee/agreements", count: 3 }];
  },
}));
import { GET } from "./route";

const req = () => new NextRequest("http://localhost/api/admin/agreements/countersign-queue");

beforeEach(() => {
  state.admin = null;
  state.reads = 0;
  state.fail = false;
});

describe("GET /api/admin/agreements/countersign-queue", () => {
  it("refuses anyone who is not an admin, before reading anything", async () => {
    const res = await GET(req());
    expect(res.status).toBe(403);
    expect(state.reads).toBe(0);
  });

  it("returns the queue counts to an admin, uncached", async () => {
    state.admin = "admin-1";
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ queues: [{ key: "coffee_supply", label: "Coffee supply agreements", href: "/admin/coffee/agreements", count: 3 }] });
  });

  it("reports a failed count as an error, not as an empty queue", async () => {
    state.admin = "admin-1";
    state.fail = true;
    const res = await GET(req());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Could not load the countersign queue" });
  });
});
