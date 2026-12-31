import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const profile = vi.hoisted(() => ({ row: null as Record<string, unknown> | null, fail: false }));
vi.mock("./accountCompletion", () => ({
  loadCompletionProfile: async () => { if (profile.fail) throw new Error("profile read failed: 57014"); return profile.row; },
}));

import { contactSatisfied, requiresContact } from "./completionRule";
import { checkContact, completeAccountUrl, contactCookieValid, contactCookieValue, isOpenForIncomplete } from "./contactGate";
import { contactRequiredResponse } from "./contactGateApi";

const COMPLETE = { role: "operator", storefront_tenant_id: null, full_name: "Sam Synthetic", email: "sam@example.test", phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701" };

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY ||= "unit-test-placeholder";
  profile.row = null;
  profile.fail = false;
});

describe("completion rule (persisted profile)", () => {
  it.each(["operator", "locator", "location_manager", "requestor", "customer", null])("requires contact for %s", (role) => {
    expect(requiresContact({ ...COMPLETE, role })).toBe(true);
    expect(contactSatisfied({ ...COMPLETE, role, phone: null })).toBe(false);
  });
  it.each(["admin", "director_of_sales", "market_leader", "sales", "placement_partner", "manufacturer"])("exempts the staff-assigned role %s", (role) => {
    expect(contactSatisfied({ role, full_name: "Staff" })).toBe(true);
  });
  it("exempts storefront customers bound to a tenant, and treats a missing profile as a new customer", () => {
    expect(contactSatisfied({ role: "customer", storefront_tenant_id: "tenant-1" })).toBe(true);
    expect(contactSatisfied(null)).toBe(false);
  });
  it("uses the sign-in email when the profile has none", () => {
    expect(contactSatisfied({ ...COMPLETE, email: null }, "sam@example.test")).toBe(true);
    expect(contactSatisfied({ ...COMPLETE, email: null }, null)).toBe(false);
  });
});

describe("signed gate cookie", () => {
  it("is valid only for its user and for ten minutes", () => {
    const now = Date.UTC(2026, 11, 30, 12);
    const value = contactCookieValue("u1", now);
    expect(contactCookieValid(value, "u1", now + 9 * 60_000)).toBe(true);
    expect(contactCookieValid(value, "u1", now + 11 * 60_000)).toBe(false);
    expect(contactCookieValid(value, "u2", now)).toBe(false);
    expect(contactCookieValid(value.replace(/.$/, value.endsWith("A") ? "B" : "A"), "u1", now)).toBe(false);
    expect(contactCookieValid("u1.9999999999", "u1", now)).toBe(false);
  });
});

describe("open pages and destinations", () => {
  it("keeps completion, callbacks, verification and recovery open", () => {
    for (const p of ["/complete-account", "/auth/callback", "/verify-email", "/reset-password", "/check-email"]) expect(isOpenForIncomplete(p), p).toBe(true);
    for (const p of ["/dashboard", "/financing", "/complete-accounting", "/marketplace"]) expect(isOpenForIncomplete(p), p).toBe(false);
  });
  it("carries the destination as a same-origin path", () => {
    expect(completeAccountUrl(new NextRequest("https://vendingconnector.com/financing?machine=m1")).toString()).toBe("https://vendingconnector.com/complete-account?next=%2Ffinancing%3Fmachine%3Dm1");
    expect(completeAccountUrl(new NextRequest("https://vendingconnector.com/")).toString()).toBe("https://vendingconnector.com/complete-account");
  });
});

describe("checkContact / contactRequiredResponse", () => {
  const req = (cookie?: string) => {
    const r = new NextRequest("https://vendingconnector.com/api/financing", { method: "POST" });
    if (cookie) r.cookies.set("vc_contact", cookie);
    return r;
  };

  it("blocks an incomplete account with CONTACT_REQUIRED", async () => {
    profile.row = { ...COMPLETE, address: "" };
    const res = await contactRequiredResponse(req(), "u1");
    expect(res?.status).toBe(403);
    expect(await res?.json()).toMatchObject({ code: "CONTACT_REQUIRED", redirect: "/complete-account" });
  });

  it("lets a complete account through", async () => {
    profile.row = COMPLETE;
    expect(await contactRequiredResponse(req(), "u1")).toBeNull();
  });

  it("answers 503 (never access) when the check fails", async () => {
    profile.fail = true;
    expect((await contactRequiredResponse(req(), "u1"))?.status).toBe(503);
  });

  it("trusts a valid cookie without reading the profile", async () => {
    profile.fail = true;
    expect(await contactRequiredResponse(req(contactCookieValue("u1")), "u1")).toBeNull();
    const load = vi.fn(async () => COMPLETE);
    expect(await checkContact(contactCookieValue("u1"), "u1", null, load)).toEqual({ satisfied: true, stamp: false });
    expect(load).not.toHaveBeenCalled();
    expect(await checkContact(undefined, "u1", null, load)).toEqual({ satisfied: true, stamp: true });
  });
});
