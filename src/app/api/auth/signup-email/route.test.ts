import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/*
 * S4-01E Step 2 (email). The account is created only for a live pending
 * registration in this browser, with the contact details from that
 * server-side record. Synthetic data only.
 */
const PENDING = {
  id: "pending-1", firstName: "Sam", lastName: "Synthetic", phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701",
  role: "locator", intent: "financing", next: "/financing?machine=m1", salesRep: "Jane Rep", attribution: null, storefrontSlug: null,
  status: "pending", userId: null, attempts: 0, expiresAt: "2026-12-30T20:00:00Z",
};
const m = vi.hoisted(() => ({
  lookup: { state: "pending" } as Record<string, unknown>,
  attempts: 1,
  existing: null as string | null,
  createResult: { ok: true, userId: "user-1" } as Record<string, unknown>,
  create: vi.fn(),
  verify: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/registration/pendingRegistration", () => ({
  REGISTRATION_COOKIE: "vc_reg",
  lookupPending: vi.fn(async () => m.lookup),
  recordAttempt: vi.fn(async () => m.attempts),
}));
vi.mock("@/lib/registration/authUsers", () => ({ findAuthUserIdByEmail: vi.fn(async () => m.existing) }));
vi.mock("@/lib/registration/accounts", () => ({ createAccountFromPending: (a: unknown) => { m.create(a); return Promise.resolve(m.createResult); } }));
vi.mock("@/lib/emailVerification", () => ({ createAndSendVerificationEmail: m.verify }));

import { POST } from "./route";

const CREDS = { email: "Synthetic@Example.test", password: "correct-horse-battery" };
function req(body: unknown, withReference = true) {
  const r = new NextRequest("https://vendingconnector.com/api/auth/signup-email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (withReference) r.cookies.set("vc_reg", "A".repeat(43));
  return r;
}

beforeEach(() => {
  m.lookup = { state: "pending", pending: { ...PENDING } };
  m.attempts = 1;
  m.existing = null;
  m.createResult = { ok: true, userId: "user-1" };
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("POST /api/auth/signup-email (S4-01E)", () => {
  it.each([["none"], ["expired"], ["completed"]])("refuses to create an account when the registration is %s", async (state) => {
    m.lookup = state === "completed" ? { state, pending: { ...PENDING, status: "completed", userId: "u9" } } : { state };
    const res = await POST(req(CREDS));
    expect(res.status).toBe(410);
    expect(await res.json()).toEqual({ code: "REGISTRATION_EXPIRED", error: "Your registration session has expired. Please enter your information again." });
    expect(m.create).not.toHaveBeenCalled();
  });

  it("refuses without the browser's reference cookie", async () => {
    m.lookup = { state: "none" };
    expect((await POST(req(CREDS, false))).status).toBe(410);
    expect(m.create).not.toHaveBeenCalled();
  });

  it("keeps the email and password rules", async () => {
    expect((await POST(req({ ...CREDS, email: "not-an-email" }))).status).toBe(400);
    expect((await POST(req({ ...CREDS, password: "short" }))).status).toBe(400);
    expect(m.create).not.toHaveBeenCalled();
  });

  it("answers an existing email with 409 and creates nothing", async () => {
    m.existing = "user-0";
    const res = await POST(req(CREDS));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("ACCOUNT_EXISTS");
    expect(m.create).not.toHaveBeenCalled();
  });

  it("creates the account from the server-side record, ignoring contact or role in the body", async () => {
    const res = await POST(req({ ...CREDS, role: "admin", phone: "999", first_name: "Mallory", address: "elsewhere", next: "https://evil.example" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true, email: "synthetic@example.test", next: "/financing?machine=m1" });
    expect(m.create).toHaveBeenCalledWith({ pending: PENDING, email: "synthetic@example.test", password: CREDS.password, channel: "email", emailConfirmed: false });
    expect(m.verify).toHaveBeenCalledWith({ userId: "user-1", email: "synthetic@example.test", firstName: "Sam", storefrontSlug: null });
    expect(res.cookies.get("vc_reg")?.maxAge).toBe(0);
    expect(JSON.stringify(body)).not.toContain(CREDS.password);
  });

  it("reports a failed creation without claiming success, keeping the registration for a retry", async () => {
    m.createResult = { ok: false, code: "PROFILE_FAILED" };
    const res = await POST(req(CREDS));
    expect(res.status).toBe(500);
    expect(res.cookies.get("vc_reg")).toBeUndefined();
    expect(m.verify).not.toHaveBeenCalled();
  });

  it("limits attempts on one registration", async () => {
    m.attempts = 11;
    expect((await POST(req(CREDS))).status).toBe(429);
    expect(m.create).not.toHaveBeenCalled();
  });

  it("never logs the password", async () => {
    m.createResult = { ok: false, code: "CREATE_FAILED" };
    await POST(req(CREDS));
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(CREDS.password);
  });
});
