import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/*
 * S4-01E §16: equipment inquiries, the coffee service application and
 * saved marketplace requests stop an incomplete account on the server
 * (not only in the browser), before any record is written.
 */
const m = vi.hoisted(() => ({ blocked: true, writes: [] as string[] }));
vi.mock("@/lib/registration/contactGateApi", () => ({
  contactRequiredResponse: async () => (m.blocked ? Response.json({ code: "CONTACT_REQUIRED", redirect: "/complete-account" }, { status: 403 }) : null),
}));
vi.mock("@/lib/apiAuth", () => ({ getUserIdFromRequest: async () => "user-1" }));
vi.mock("@/lib/commerce/quoteHttp", async () => {
  const real = await vi.importActual<typeof import("@/lib/commerce/quoteHttp")>("@/lib/commerce/quoteHttp");
  return {
    ...real,
    quoteRoute: async (handler: () => Promise<Response>) => handler(),
    requireWriteTools: async () => undefined,
    requireCustomer: async () => ({ actor: {}, viewer: { userId: "user-1", storefront: null } }),
  };
});
vi.mock("@/lib/supabaseAdmin", () => {
  const chain: Record<string, unknown> = {};
  for (const k of ["select", "eq", "maybeSingle", "single", "insert", "upsert", "update"]) chain[k] = () => chain;
  return { supabaseAdmin: { from: (t: string) => { m.writes.push(t); return chain; } } };
});

const req = (url: string, body: unknown) =>
  new NextRequest(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

beforeEach(() => {
  m.blocked = true;
  m.writes = [];
});

describe("contact gate on customer actions", () => {
  it("blocks an equipment inquiry", async () => {
    const { POST } = await import("@/app/api/assistant/listing-inquiry/route");
    const res = await POST(req("https://vendingconnector.com/api/assistant/listing-inquiry", { machine_listing_id: "00000000-0000-4000-8000-000000000001", message: null, thread_id: null }));
    expect(res.status).toBe(403);
    expect(m.writes).toEqual([]);
  });

  it("blocks a coffee service application", async () => {
    const { POST } = await import("@/app/api/coffee/apply/route");
    const res = await POST(req("https://vendingconnector.com/api/coffee/apply", { business_name: "Synthetic Co" }));
    expect(res.status).toBe(403);
    expect(m.writes).toEqual([]);
  });

  it("blocks saving a marketplace request", async () => {
    const { POST } = await import("@/app/api/saved-requests/route");
    const res = await POST(req("https://vendingconnector.com/api/saved-requests", { requestId: "r1" }));
    expect(res.status).toBe(403);
    expect(m.writes).toEqual([]);
  });

  it("lets a complete account through to the route's own checks", async () => {
    m.blocked = false;
    const { POST } = await import("@/app/api/saved-requests/route");
    await POST(req("https://vendingconnector.com/api/saved-requests", { requestId: "r1" }));
    expect(m.writes).toEqual(["saved_requests"]);
  });
});
