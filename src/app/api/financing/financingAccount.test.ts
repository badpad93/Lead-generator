import { describe, it, expect, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { createSupabaseStub, type StubStore } from "@/lib/assistant/__testutils__/supabaseStub";

/**
 * S4-01B: the financing application needs an account. Anonymous submits
 * are refused (no application, no provisioned guest account, no email or
 * CRM record); ownership comes from the verified session only; and an
 * applicant's existing CRM lead is reused instead of a second one.
 * Synthetic data; Resend, accounts and workflows are stubbed.
 */
const store: StubStore = {};
const stub = createSupabaseStub(store, []);
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { from: (t: string) => stub.from(t) } }));
const auth = { userId: null as string | null };
// S4-01E: the contact gate is covered in contactGate tests; open by default here.
const contactGate = vi.hoisted(() => ({ blocked: false }));
vi.mock("@/lib/registration/contactGateApi", () => ({
  contactRequiredResponse: async () =>
    contactGate.blocked ? Response.json({ code: "CONTACT_REQUIRED", redirect: "/complete-account" }, { status: 403 }) : null,
}));
vi.mock("@/lib/apiAuth", () => ({ getUserIdFromRequest: async () => auth.userId }));
vi.mock("@/lib/confirmationEmail", () => ({ sendFormConfirmationEmails: async () => undefined }));
const provisioned: unknown[] = [];
vi.mock("@/lib/auth/provisionalAccount", () => ({
  provisionAccountForGuestCheckout: async (input: unknown) => {
    provisioned.push(input);
    return { userId: "44444444-4444-4444-8444-000000000004" };
  },
}));
const emails: Array<Record<string, unknown>> = [];
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: Record<string, unknown>) => { emails.push(m); return { data: { id: "em" }, error: null }; } }; } }));
vi.mock("@/lib/salesAccountResolver", () => ({ findOrCreateSalesAccount: async () => ({ id: "acct-new" }) }));
vi.mock("@/lib/workflows/hooks", () => ({ spawnFromFinancingApplication: async () => undefined }));

import { POST } from "./route";

const U1 = "11111111-1111-4111-8111-000000000001";
const U2 = "11111111-1111-4111-8111-000000000002";
const BODY = {
  full_name: "Jamie Doe", email: "Jamie.Doe@example.test", phone: "512-555-0100",
  credit_score_range: "750+", citizenship_status: "US Citizen", date_of_birth: "1990-01-01",
  agreed_provide_docs: true, agreed_accurate_info: true,
};
const post = (body: unknown) => POST(new NextRequest("http://localhost/api/financing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  for (const k of Object.keys(store)) delete store[k];
  store.financing_applications = [];
  store.sales_leads = [];
  store.guest_checkout_sessions = [];
  emails.length = 0;
  provisioned.length = 0;
  auth.userId = U1;
  contactGate.blocked = false;
});

describe("POST /api/financing needs an account", () => {
  it("refuses an anonymous submission without saving, provisioning, emailing or touching the CRM", async () => {
    auth.userId = null;
    const res = await post(BODY);
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ requires_sign_in: true });
    expect(store.financing_applications).toHaveLength(0);
    expect(store.sales_leads).toHaveLength(0);
    expect(store.guest_checkout_sessions).toHaveLength(0);
    expect(provisioned).toHaveLength(0);
    expect(emails).toHaveLength(0);
  });

  it("S4-01E: refuses an account without complete contact details before saving anything", async () => {
    contactGate.blocked = true;
    const res = await post(BODY);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "CONTACT_REQUIRED", redirect: "/complete-account" });
    expect(store.financing_applications).toHaveLength(0);
    expect(store.sales_leads).toHaveLength(0);
    expect(emails).toHaveLength(0);
  });

  it("owns the application by the signed-in user, never an id from the body", async () => {
    const res = await post({ ...BODY, user_id: U2 });
    expect(res.status).toBe(200);
    expect(store.financing_applications).toHaveLength(1);
    expect(store.financing_applications[0].user_id).toBe(U1);
    expect(provisioned).toHaveLength(0);
    expect(emails.some((m) => String(m.subject).includes("set a password"))).toBe(false);
  });
});

describe("financing CRM lead", () => {
  it("reuses the applicant's signup lead (matched by email) and notes the submission without its answers", async () => {
    store.sales_leads = [{
      id: "lead-signup", email: "jamie.doe@example.test", business_name: "J. Doe", status: "new",
      source: "website_signup", account_id: "acct-1", notes: "Registered via email as operator.", created_at: "2026-12-01T00:00:00Z",
    }];
    const res = await post(BODY);
    const json = await res.json();
    expect(json.crmLeadId).toBe("lead-signup");
    expect(store.sales_leads).toHaveLength(1);
    const lead = store.sales_leads[0];
    expect(lead.status).toBe("new");
    expect(lead.notes).toMatch(/Financing pre-qualification submitted \d{4}-\d{2}-\d{2}\./);
    expect(String(lead.notes)).not.toMatch(/750|Citizen|1990|credit/i);
  });

  it("notes a repeat submission on the same day only once", async () => {
    store.sales_leads = [{ id: "lead-signup", email: "jamie.doe@example.test", business_name: "x", status: "new", notes: "", created_at: "2026-12-01T00:00:00Z" }];
    await post(BODY);
    await post(BODY);
    expect(String(store.sales_leads[0].notes).match(/Financing pre-qualification submitted/g)).toHaveLength(1);
  });

  it("still creates the financing lead when the applicant has none", async () => {
    await post(BODY);
    expect(store.sales_leads).toHaveLength(1);
    expect(store.sales_leads[0]).toMatchObject({ source: "financing_application", email: BODY.email, account_id: "acct-new" });
  });
});
