import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/*
 * S4-01E Step 1: the seven contact fields are validated and stored
 * server-side behind an httpOnly reference. Nothing here creates an
 * account, a CRM lead or a message. Synthetic data only.
 */
const db = vi.hoisted(() => ({
  saved: [] as Array<{ ref: string | null | undefined; contact: Record<string, string>; ctx: Record<string, unknown> }>,
  lookup: { state: "none" } as Record<string, unknown>,
  overLimit: false,
  failSave: false,
  discarded: [] as Array<string | null | undefined>,
}));
vi.mock("@/lib/registration/pendingRegistration", () => ({
  REGISTRATION_COOKIE: "vc_reg",
  PENDING_TTL_MINUTES: 60,
  savePending: vi.fn(async (ref: string | null | undefined, contact: Record<string, string>, ctx: Record<string, unknown>) => {
    if (db.failSave) throw new Error("insert failed: 23514");
    db.saved.push({ ref, contact, ctx });
    return ref ?? "R".repeat(43);
  }),
  lookupPending: vi.fn(async () => db.lookup),
  discardPending: vi.fn(async (ref: string | null | undefined) => { db.discarded.push(ref); }),
  networkOverLimit: vi.fn(async () => db.overLimit),
  maybeCleanup: vi.fn(async () => undefined),
}));
const sideEffects = vi.hoisted(() => ({ createUser: vi.fn(), capture: vi.fn(), send: vi.fn() }));
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { auth: { admin: { createUser: sideEffects.createUser } }, from: () => { throw new Error("no direct table access expected"); } } }));
vi.mock("@/lib/signupLead", () => ({ captureSignupLead: sideEffects.capture }));
vi.mock("@/lib/emailVerification", () => ({ createAndSendVerificationEmail: sideEffects.send }));

import { DELETE, GET, POST } from "./route";

const STEP1 = { first_name: "Zoë", last_name: "O'Brien-Núñez", phone: " (512) 555-0142 ", address: "1 Synthetic Way", city: "Austin", state: "texas", zip: "78701" };

function req(method: string, body?: unknown, cookies: Record<string, string> = {}, url = "https://vendingconnector.com/api/registration") {
  const r = new NextRequest(url, { method, headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" }, body: body === undefined ? undefined : JSON.stringify(body) });
  for (const [k, v] of Object.entries(cookies)) r.cookies.set(k, v);
  return r;
}

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY ||= "unit-test-placeholder";
  db.saved = [];
  db.lookup = { state: "none" };
  db.overLimit = false;
  db.failSave = false;
  db.discarded = [];
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("POST /api/registration", () => {
  it("stores normalized details server-side and returns only an httpOnly reference", async () => {
    const res = await POST(req("POST", { ...STEP1, intent: "financing", next: "/financing?machine=m1", rep: "Jane Rep" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toEqual({ ok: true, next: "/financing?machine=m1" });
    expect(db.saved[0].contact).toEqual({ firstName: "Zoë", lastName: "O'Brien-Núñez", phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701" });
    expect(db.saved[0].ctx).toMatchObject({ role: "operator", intent: "financing", next: "/financing?machine=m1", salesRep: "Jane Rep" });
    // The client network is only ever kept as a keyed hash (rate limiting, never authorization).
    expect(db.saved[0].ctx.networkHash).toMatch(/^[0-9a-f]{64}$/);
    const cookie = res.cookies.get("vc_reg");
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", maxAge: 3600, secure: true });
    expect(JSON.stringify(body)).not.toContain("555");
  });

  it("creates no account, CRM lead or message", async () => {
    await POST(req("POST", STEP1));
    expect(sideEffects.createUser).not.toHaveBeenCalled();
    expect(sideEffects.capture).not.toHaveBeenCalled();
    expect(sideEffects.send).not.toHaveBeenCalled();
  });

  it("updates the same browser's pending registration instead of starting another", async () => {
    await POST(req("POST", STEP1, { vc_reg: "A".repeat(43) }));
    expect(db.saved[0].ref).toBe("A".repeat(43));
  });

  it.each([
    ["phone", "", "Please enter your phone number."],
    ["phone", "   ", "Please enter your phone number."],
    ["phone", "512-555-014", "Please enter a valid 10-digit phone number."],
    ["phone", "512-555-01421", "Please enter a valid 10-digit phone number."],
    ["phone", "phone me", "Please enter a valid 10-digit phone number."],
    ["phone", "(112) 555-0142", "Please enter a valid 10-digit phone number."],
    ["address", " ", "Please enter your street address."],
    ["first_name", "", "Please enter your first name."],
    ["last_name", "", "Please enter your last name."],
    ["city", "", "Please enter your city."],
    ["state", "ZZ", "Please choose your state."],
    ["zip", "7870", "Please enter a valid ZIP code, like 12345 or 12345-6789."],
  ])("rejects %s=%j with %j and stores nothing", async (field, value, message) => {
    const res = await POST(req("POST", { ...STEP1, [field]: value }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.issues.map((i: { message: string }) => i.message)).toContain(message);
    expect(db.saved).toHaveLength(0);
  });

  it("accepts the common US phone formats", async () => {
    for (const phone of ["5125550142", "512.555.0142", "+1 512 555 0142", "1-512-555-0142", "(512)555-0142"]) {
      expect((await POST(req("POST", { ...STEP1, phone }))).status, phone).toBe(200);
    }
    expect(new Set(db.saved.map((s) => s.contact.phone))).toEqual(new Set(["(512) 555-0142"]));
  });

  it("drops an unsafe return path and unknown intent", async () => {
    await POST(req("POST", { ...STEP1, intent: "admin", next: "https://evil.example/x" }));
    expect(db.saved[0].ctx).toMatchObject({ intent: null, next: null });
    await POST(req("POST", { ...STEP1, next: "//evil.example" }));
    expect(db.saved[1].ctx.next).toBeNull();
  });

  it("rate limits by network without storing anything", async () => {
    db.overLimit = true;
    const res = await POST(req("POST", STEP1));
    expect(res.status).toBe(429);
    expect(db.saved).toHaveLength(0);
  });

  it("reports a save failure with the approved message and no details", async () => {
    db.failSave = true;
    const res = await POST(req("POST", STEP1));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "We couldn't save your information. Please try again." });
    expect(res.cookies.get("vc_reg")).toBeUndefined();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/555|Synthetic Way|Zoë/);
  });
});

describe("GET /api/registration", () => {
  it("returns nothing without this browser's reference", async () => {
    expect(await (await GET(req("GET"))).json()).toEqual({ state: "none" });
  });

  it("reports an expired registration without details", async () => {
    db.lookup = { state: "expired" };
    expect(await (await GET(req("GET", undefined, { vc_reg: "A".repeat(43) }))).json()).toEqual({ state: "expired" });
  });

  it("returns the stored details to the browser holding the reference (Back, reload)", async () => {
    db.lookup = { state: "pending", pending: { firstName: "Sam", lastName: "Synthetic", phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701", role: "locator", intent: "locator", next: "/locators", storefrontSlug: null, expiresAt: "2026-12-30T20:00:00Z", id: "p1", status: "pending", userId: null, attempts: 0, salesRep: null, attribution: null } };
    const res = await GET(req("GET", undefined, { vc_reg: "A".repeat(43) }));
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({ state: "pending", role: "locator", next: "/locators", contact: { firstName: "Sam", phone: "(512) 555-0142", state: "TX" } });
    expect(body.id).toBeUndefined();
  });
});

describe("DELETE /api/registration", () => {
  it("discards the pending registration and clears the reference", async () => {
    const res = await DELETE(req("DELETE", undefined, { vc_reg: "A".repeat(43) }));
    expect(db.discarded).toEqual(["A".repeat(43)]);
    expect(res.cookies.get("vc_reg")?.maxAge).toBe(0);
  });
});
