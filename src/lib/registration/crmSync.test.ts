import { beforeEach, describe, expect, it, vi } from "vitest";

/* S4-01E §18: CRM failures never affect the account and are retried idempotently. */
const m = vi.hoisted(() => ({
  results: [] as Array<Record<string, unknown> | Error>,
  inputs: [] as Array<Record<string, unknown>>,
  markers: [] as Array<Record<string, unknown>>,
}));
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: { auth: { admin: { updateUserById: async (_id: string, attrs: { app_metadata: Record<string, unknown> }) => { m.markers.push(attrs.app_metadata); return { error: null }; } } } },
}));
vi.mock("@/lib/signupLead", () => ({
  captureSignupLead: async (input: Record<string, unknown>) => {
    m.inputs.push(input);
    const next = m.results.shift() ?? { leadId: "lead-1", created: false, filled: [] };
    if (next instanceof Error) throw next;
    return next;
  },
}));

import { captureWithRetry, retryPendingCrmSync } from "./crmSync";

const COMPLETE = { role: "operator", storefront_tenant_id: null, full_name: "Sam Synthetic", email: "sam@example.test", phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701" };
const INPUT = { email: "sam@example.test", fullName: "Sam Synthetic", phone: "(512) 555-0142", role: "operator", channel: "google" as const };

beforeEach(() => {
  m.results = [];
  m.inputs = [];
  m.markers = [];
});

describe("captureWithRetry", () => {
  it("marks the account for a retry when the CRM write fails, without throwing", async () => {
    m.results = [{ leadId: null, created: false, failed: true }];
    expect(await captureWithRetry("u1", INPUT)).toEqual({ created: false, ok: false });
    expect(Object.keys(m.markers[0])).toEqual(["crm_sync_pending"]);
    m.results = [new Error("network")];
    expect(await captureWithRetry("u1", INPUT)).toEqual({ created: false, ok: false });
  });

  it("writes no marker when the CRM write succeeds", async () => {
    expect(await captureWithRetry("u1", INPUT)).toEqual({ created: false, ok: true });
    expect(m.markers).toEqual([]);
  });
});

describe("retryPendingCrmSync", () => {
  const user = (meta: Record<string, unknown> = {}) => ({ id: "u1", email: "sam@example.test", app_metadata: meta });

  it("does nothing without the marker (no new leads for existing customers)", async () => {
    await retryPendingCrmSync(user(), COMPLETE);
    expect(m.inputs).toEqual([]);
  });

  it("retries a complete account's lead and clears the marker", async () => {
    await retryPendingCrmSync(user({ crm_sync_pending: "2026-12-30T12:00:00Z" }), COMPLETE);
    expect(m.inputs[0]).toMatchObject({ email: "sam@example.test", phone: "(512) 555-0142", channel: "account_completion" });
    expect(m.markers).toEqual([{ crm_sync_pending: null }]);
  });

  it("keeps the marker when the retry fails again", async () => {
    m.results = [{ leadId: null, created: false, failed: true }];
    await retryPendingCrmSync(user({ crm_sync_pending: "x" }), COMPLETE);
    expect(m.markers).toEqual([]);
  });

  it("clears the marker for storefront customers and staff instead of making leads", async () => {
    await retryPendingCrmSync(user({ crm_sync_pending: "x" }), { ...COMPLETE, role: "customer", storefront_tenant_id: "t1" });
    await retryPendingCrmSync(user({ crm_sync_pending: "x" }), { role: "admin" });
    expect(m.inputs).toEqual([]);
    expect(m.markers).toEqual([{ crm_sync_pending: null }, { crm_sync_pending: null }]);
  });
});
