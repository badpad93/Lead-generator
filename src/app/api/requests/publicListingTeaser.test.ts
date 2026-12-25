import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { createFakeSupabase, hasCall, type FakeCall, type FakeResolver } from "@/lib/testing/fakeSupabase";
import {
  HIDDEN_VENDING_REQUEST_FIELDS,
  publicRouteListing,
  publicUserListing,
  teaserVendingRequest,
} from "@/lib/publicListingShapes";

/*
 * SEC-14 regression: public GETs must return an allowlisted teaser to
 * anonymous / non-owner callers — no paid-lead contact fields, seller
 * contacts, street address or other users' private rows. Owners, buyers
 * and admins keep full data. All data is synthetic.
 */

const OWNER = "00000000-0000-4000-8000-0000000000a1";
const STRANGER = "00000000-0000-4000-8000-0000000000b2";
const ADMIN = "00000000-0000-4000-8000-0000000000d4";

const PAID = {
  contact_phone: "555-0199",
  contact_email: "decision@example.test",
  decision_maker_name: "Pat Synthetic",
  seller_name: "Original Seller Synthetic",
  location_name: "Synthetic Plaza",
  address: "42 Synthetic Ave",
  zip: "99999",
  contact_preference: "phone",
};

function requestRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "req-1",
    created_by: OWNER,
    title: "Office — Synthetic Plaza",
    description: "Busy office",
    city: "Testville",
    state: "TX",
    location_type: "office",
    machine_types_wanted: ["snack"],
    estimated_daily_traffic: 300,
    price: 199,
    commission_offered: true,
    commission_notes: "10%",
    urgency: "asap",
    status: "open",
    is_public: true,
    lead_type: "standard",
    views: 3,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    internal_notes: "do not leak",
    profiles: { id: OWNER, full_name: "Owner Person", company_name: "Synthetic Plaza LLC", verified: true },
    ...PAID,
    ...overrides,
  };
}

function expectNoPaidFields(obj: Record<string, unknown>) {
  const json = JSON.stringify(obj);
  for (const v of ["555-0199", "decision@example.test", "Pat Synthetic", "Original Seller Synthetic", "Synthetic Plaza", "42 Synthetic Ave", "do not leak", "Owner Person"]) {
    expect(json).not.toContain(v);
  }
}

const auth = { userId: null as string | null, role: null as string | null };
vi.mock("@/lib/apiAuth", () => ({ getUserIdFromRequest: async () => auth.userId }));
vi.mock("@/lib/adminAuth", () => ({ getAdminUserId: async () => (auth.role === "admin" ? auth.userId : null) }));
vi.mock("@/lib/confirmationEmail", () => ({ sendFormConfirmationEmails: async () => undefined }));
vi.mock("@/lib/locationAgreementEmail", () => ({ sendLocationAgreementEmail: async () => undefined }));

let rows: Record<string, unknown[] | Record<string, unknown> | null> = {};
let purchased = false;
function resolveFixtureRow(table: string, calls: FakeCall[]) {
  const r = rows[table];
  if (hasCall(calls, "single") || hasCall(calls, "maybeSingle")) {
    return { data: Array.isArray(r) ? r[0] ?? null : r };
  }
  return { data: r, count: Array.isArray(r) ? r.length : 0 };
}

const purchaseLookup = () => ({ data: purchased ? { id: "p1" } : null });

const fixedTables: Record<string, (calls: FakeCall[]) => { data: unknown }> = {
  profiles: () => ({ data: auth.userId ? { role: auth.role, state: "TX" } : null }),
  lead_purchases: (calls) => (hasCall(calls, "maybeSingle") ? purchaseLookup() : { data: [] }),
  user_listing_purchases: () => purchaseLookup(),
  saved_requests: () => ({ data: [] }),
};

const resolver: FakeResolver = (table: string, calls: FakeCall[]) => {
  const fixed = fixedTables[table];
  if (fixed) return fixed(calls);
  if (hasCall(calls, "update")) return { data: null };
  return resolveFixtureRow(table, calls);
};
const fake = createFakeSupabase(resolver);
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { from: (t: string) => fake.client.from(t) } }));

import { GET as listRequests } from "./route";
import { GET as getRequest } from "./[id]/route";
import { GET as listRoutes } from "../routes/route";
import { GET as getRoute } from "../routes/[id]/route";
import { GET as listUserListings } from "../user-listings/route";
import { GET as getUserListing } from "../user-listings/[id]/route";

const get = (url: string) => new NextRequest(`http://localhost${url}`);
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  fake.queries.length = 0;
  auth.userId = null;
  auth.role = null;
  purchased = false;
  rows = {};
});

describe("teaser shape helpers", () => {
  it("teaserVendingRequest drops paid and identifying fields but keeps response keys", () => {
    const out = teaserVendingRequest(requestRow());
    expectNoPaidFields(out);
    for (const f of HIDDEN_VENDING_REQUEST_FIELDS) {
      expect(out).toHaveProperty(f, null);
    }
    expect(out.title).toBe("Office");
    expect(out.city).toBe("Testville");
    expect(out.price).toBe(199);
    expect(out).not.toHaveProperty("created_by");
  });

  it("operator teaser hides city/description but keeps zip only when asked", () => {
    expect(teaserVendingRequest(requestRow(), { isOperator: true }).city).toBeNull();
    expect(teaserVendingRequest(requestRow(), { isOperator: true }).zip).toBeNull();
    expect(teaserVendingRequest(requestRow(), { isOperator: true, keepZip: true }).zip).toBe("99999");
  });

  it("publicRouteListing removes contact fields, created_by and seller identity", () => {
    const out = publicRouteListing({
      id: "r1", title: "Route", status: "active", created_by: OWNER,
      contact_email: "seller@example.test", contact_phone: "555-0123",
      profiles: { id: OWNER, full_name: "Seller Person", company_name: "Seller Co", verified: true },
    });
    expect(JSON.stringify(out)).not.toMatch(/seller@example|555-0123|Seller Person|Seller Co|created_by/);
    expect(out.profiles).toEqual({ verified: true });
  });

  it("publicUserListing removes contacts and internal ids", () => {
    const out = publicUserListing({
      id: "u1", title: "Loc", status: "active", contact_name: "C", contact_phone: "555-0111",
      contact_email: "c@example.test", owner_name: "O", owner_email: "o@example.test",
      source_lead_id: "lead-internal", source_submission_id: "sub-internal", reminder_sent_at: "x",
    });
    expect(JSON.stringify(out)).not.toMatch(/555-0111|c@example|o@example|lead-internal|sub-internal|reminder_sent_at/);
    expect(out.contact_phone).toBeNull();
  });
});

describe("GET /api/requests", () => {
  it("anonymous browse gets teaser rows without paid fields or poster identity", async () => {
    rows.vending_requests = [requestRow()];
    const body = await (await listRequests(get("/api/requests"))).json();
    expect(body.requests).toHaveLength(1);
    expectNoPaidFields(body.requests[0]);
    expect(body.requests[0].profiles).toBeNull();
  });

  it("operators keep zip but not city (existing rule) and get no contact fields", async () => {
    auth.userId = STRANGER;
    auth.role = "operator";
    rows.vending_requests = [requestRow()];
    const body = await (await listRequests(get("/api/requests"))).json();
    const r = body.requests[0];
    expect(r.zip).toBe("99999");
    expect(r.city).toBeNull();
    expect(r.contact_phone).toBeNull();
    expect(r.decision_maker_name).toBeNull();
  });

  it("owners see their own rows in full", async () => {
    auth.userId = OWNER;
    auth.role = "requestor";
    rows.vending_requests = [requestRow()];
    const body = await (await listRequests(get("/api/requests?mine=true"))).json();
    expect(body.requests[0].contact_phone).toBe("555-0199");
  });

  it("mine/saved views require a session and ignore the user_id query param", async () => {
    rows.vending_requests = [requestRow({ is_public: false })];
    const anon = await listRequests(get(`/api/requests?mine=true&user_id=${OWNER}`));
    expect(anon.status).toBe(401);
    const anonSaved = await listRequests(get(`/api/requests?saved=true&user_id=${OWNER}`));
    expect(anonSaved.status).toBe(401);

    auth.userId = STRANGER;
    auth.role = "operator";
    await listRequests(get(`/api/requests?mine=true&user_id=${OWNER}`));
    const q = fake.queries.find((x) => x.table === "vending_requests")!;
    expect(q.calls).toContainEqual({ method: "eq", args: ["created_by", STRANGER] });
    expect(q.calls).not.toContainEqual({ method: "eq", args: ["created_by", OWNER] });
  });
});

describe("GET /api/requests/[id]", () => {
  it("anonymous gets the teaser only", async () => {
    rows.vending_requests = requestRow();
    const res = await getRequest(get("/api/requests/req-1"), ctx("req-1"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expectNoPaidFields(body);
    expect(body.contact_email).toBeNull();
  });

  it("logged-in non-buyer gets the teaser only", async () => {
    auth.userId = STRANGER;
    auth.role = "operator";
    rows.vending_requests = requestRow();
    const body = await (await getRequest(get("/api/requests/req-1"), ctx("req-1"))).json();
    expectNoPaidFields(body);
    expect(body.city).toBeNull();
  });

  it("buyer gets full lead details", async () => {
    auth.userId = STRANGER;
    auth.role = "operator";
    purchased = true;
    rows.vending_requests = requestRow();
    const body = await (await getRequest(get("/api/requests/req-1"), ctx("req-1"))).json();
    expect(body.contact_phone).toBe("555-0199");
  });

  it("owner and admin get full details", async () => {
    rows.vending_requests = requestRow();
    auth.userId = OWNER;
    auth.role = "requestor";
    expect((await (await getRequest(get("/api/requests/req-1"), ctx("req-1"))).json()).contact_email).toBe("decision@example.test");
    auth.userId = ADMIN;
    auth.role = "admin";
    expect((await (await getRequest(get("/api/requests/req-1"), ctx("req-1"))).json()).contact_email).toBe("decision@example.test");
  });

  it("other users' private requests are not visible", async () => {
    auth.userId = STRANGER;
    auth.role = "operator";
    rows.vending_requests = requestRow({ is_public: false });
    expect((await getRequest(get("/api/requests/req-1"), ctx("req-1"))).status).toBe(404);
  });
});

const routeRow = (overrides: Record<string, unknown> = {}) => ({
  id: "route-1", created_by: OWNER, title: "Route", city: "Testville", state: "TX", status: "active",
  num_machines: 5, num_locations: 3, asking_price: 10000,
  contact_email: "seller@example.test", contact_phone: "555-0123",
  profiles: { id: OWNER, full_name: "Seller Person", company_name: "Seller Co", verified: true },
  ...overrides,
});

describe("GET /api/routes and /api/routes/[id]", () => {
  it("anonymous list gets no seller contacts, created_by or identity", async () => {
    rows.route_listings = [routeRow()];
    const body = await (await listRoutes(get("/api/routes"))).json();
    expect(JSON.stringify(body)).not.toMatch(/seller@example|555-0123|Seller Person|Seller Co|created_by/);
    expect(body.routes[0].asking_price).toBe(10000);
  });

  it("owner sees own row in full in the list", async () => {
    auth.userId = OWNER;
    auth.role = "operator";
    rows.route_listings = [routeRow()];
    const body = await (await listRoutes(get("/api/routes"))).json();
    expect(body.routes[0].contact_email).toBe("seller@example.test");
  });

  it("anonymous detail gets the public shape; pending listings are hidden", async () => {
    rows.route_listings = routeRow();
    const body = await (await getRoute(get("/api/routes/route-1"), ctx("route-1"))).json();
    expect(JSON.stringify(body)).not.toMatch(/seller@example|555-0123|Seller Person|created_by/);

    rows.route_listings = routeRow({ status: "pending" });
    expect((await getRoute(get("/api/routes/route-1"), ctx("route-1"))).status).toBe(404);
  });

  it("owner sees own pending listing in full", async () => {
    auth.userId = OWNER;
    auth.role = "operator";
    rows.route_listings = routeRow({ status: "pending" });
    const res = await getRoute(get("/api/routes/route-1"), ctx("route-1"));
    expect(res.status).toBe(200);
    expect((await res.json()).contact_phone).toBe("555-0123");
  });
});

const listingRow = (overrides: Record<string, unknown> = {}) => ({
  id: "ul-1", seller_id: OWNER, title: "Location", listing_type: "location", price: 500,
  city: "Testville", state: "TX", status: "active", is_public: true,
  contact_name: "Contact Synthetic", contact_phone: "555-0111", contact_email: "c@example.test",
  owner_name: "Owner Synthetic", owner_email: "o@example.test", source_lead_id: "lead-internal",
  profiles: { full_name: "Seller Person", company_name: "Seller Co", city: "Testville", state: "TX" },
  ...overrides,
});

describe("GET /api/user-listings and /api/user-listings/[id]", () => {
  it("public list never returns contacts or internal ids", async () => {
    rows.user_listings = [listingRow()];
    const body = await (await listUserListings(get("/api/user-listings"))).json();
    expect(JSON.stringify(body)).not.toMatch(/555-0111|c@example|o@example|Contact Synthetic|Owner Synthetic|lead-internal/);
    expect(body.listings[0].price).toBe(500);
  });

  it("public detail returns the teaser; non-public listings 404", async () => {
    rows.user_listings = listingRow();
    const res = await getUserListing(get("/api/user-listings/ul-1"), ctx("ul-1"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(JSON.stringify(body)).not.toMatch(/555-0111|c@example|o@example|lead-internal/);
    expect(body.contact_phone).toBeNull();
    expect(body.profiles.company_name).toBe("Seller Co");

    rows.user_listings = listingRow({ status: "pending_approval" });
    expect((await getUserListing(get("/api/user-listings/ul-1"), ctx("ul-1"))).status).toBe(404);
  });

  it("seller and buyer get full details", async () => {
    rows.user_listings = listingRow();
    auth.userId = OWNER;
    expect((await (await getUserListing(get("/api/user-listings/ul-1"), ctx("ul-1"))).json()).contact_phone).toBe("555-0111");
    auth.userId = STRANGER;
    purchased = true;
    expect((await (await getUserListing(get("/api/user-listings/ul-1"), ctx("ul-1"))).json()).contact_phone).toBe("555-0111");
  });
});
