import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/* S4-01E "Complete Your Account" API. Synthetic data only. */
const m = vi.hoisted(() => ({
  user: { id: "u1", email: "sam@example.test" } as Record<string, unknown> | null,
  status: { required: true, complete: false, email: "sam@example.test", contact: { firstName: "Sam", lastName: "", phone: "", address: "", city: "", state: "", zip: "" } } as Record<string, unknown>,
  saved: [] as unknown[],
  failSave: false,
}));
vi.mock("@/lib/apiAuth", () => ({ getAuthUserFromRequest: async () => m.user }));
vi.mock("@/lib/registration/accountCompletion", () => ({
  contactStatus: async () => m.status,
  saveAccountContact: async (...args: unknown[]) => { if (m.failSave) throw new Error("profile write failed: 57014"); m.saved.push(args); return {}; },
}));

import { GET, POST } from "./route";

const BODY = { first_name: "Sam", last_name: "Synthetic", phone: "512.555.0142", address: "1 Synthetic Way", city: "Austin", state: "Texas", zip: "78701" };
const post = (body: unknown) => POST(new NextRequest("https://vendingconnector.com/api/account/contact", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY ||= "unit-test-placeholder";
  m.user = { id: "u1", email: "sam@example.test" };
  m.saved = [];
  m.failSave = false;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("/api/account/contact", () => {
  it("needs a signed-in account", async () => {
    m.user = null;
    expect((await GET(new NextRequest("https://vendingconnector.com/api/account/contact"))).status).toBe(401);
    expect((await post(BODY)).status).toBe(401);
  });

  it("returns what the account has, for prefill, without caching", async () => {
    const res = await GET(new NextRequest("https://vendingconnector.com/api/account/contact"));
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ required: true, complete: false, contact: { firstName: "Sam" } });
    expect(res.cookies.get("vc_contact")).toBeUndefined();
  });

  it("saves normalized details for the signed-in account only and opens the gate", async () => {
    const res = await post({ ...BODY, user_id: "someone-else" });
    expect(res.status).toBe(200);
    expect(m.saved[0]).toEqual(["u1", "sam@example.test", { firstName: "Sam", lastName: "Synthetic", phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701" }]);
    expect(res.cookies.get("vc_contact")?.httpOnly).toBe(true);
  });

  it("rejects incomplete details field by field", async () => {
    const res = await post({ ...BODY, phone: " ", zip: "" });
    expect(res.status).toBe(400);
    expect((await res.json()).issues.map((i: { field: string }) => i.field)).toEqual(["phone", "zip"]);
    expect(m.saved).toEqual([]);
  });

  it("reports a failed save without claiming success", async () => {
    m.failSave = true;
    const res = await post(BODY);
    expect(res.status).toBe(503);
    expect(res.cookies.get("vc_contact")).toBeUndefined();
  });
});
