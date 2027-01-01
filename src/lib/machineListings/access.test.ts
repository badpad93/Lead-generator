import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ user: null as { id: string } | null, role: "operator", allowlisted: false, lookups: 0 }));
vi.mock("@/lib/apiAuth", () => ({ getAuthUserFromRequest: async () => { mocks.lookups++; return mocks.user; } }));
vi.mock("@/lib/adminAuth", () => ({ isConfirmedAllowlistedAdmin: () => mocks.allowlisted }));
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: mocks.role } }) }) }) }) },
}));

import { canReadListing } from "./access";

const req = new NextRequest("https://example.test/api/machine-listings/x");
const used = { status: "active", condition: "good", created_by: "seller" };
const fresh = { status: "active", condition: "new", created_by: "seller" };

describe("canReadListing", () => {
  beforeEach(() => Object.assign(mocks, { user: null, role: "operator", allowlisted: false, lookups: 0 }));

  it("keeps published new and manufacturer equipment public, without an account lookup", async () => {
    expect(await canReadListing(req, fresh)).toBe(true);
    expect(await canReadListing(req, { ...fresh, status: "sold" })).toBe(true);
    expect(await canReadListing(req, { ...used, manufacturer_partner_id: "m" })).toBe(true);
    expect(mocks.lookups).toBe(0);
  });

  it("asks for an account for used machines", async () => {
    expect(await canReadListing(req, used)).toBe(false);
    mocks.user = { id: "buyer" };
    expect(await canReadListing(req, used)).toBe(true);
  });

  it.each(["pending", "rejected", "inactive", undefined])("keeps a %s listing to its seller and administrators", async (status) => {
    const row = { ...fresh, status };
    expect(await canReadListing(req, row)).toBe(false);
    mocks.user = { id: "buyer" };
    expect(await canReadListing(req, row)).toBe(false);
    mocks.user = { id: "seller" };
    expect(await canReadListing(req, row)).toBe(true);
    mocks.user = { id: "staff" };
    mocks.role = "admin";
    expect(await canReadListing(req, row)).toBe(true);
    mocks.role = "sales";
    mocks.allowlisted = true;
    expect(await canReadListing(req, row)).toBe(true);
  });
});
