import { beforeEach, describe, expect, it, vi } from "vitest";

/* S4-01E §18: CRM failures never affect the account and are retried idempotently. */
const m = vi.hoisted(() => ({
  results: [] as Array<Record<string, unknown> | Error>,
  inputs: [] as Array<Record<string, unknown>>,
  markers: [] as Array<Record<string, unknown>>,
  lease: true as boolean | "error",
  claims: 0,
  releases: 0,
  profile: null as Record<string, unknown> | null,
}));
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    auth: { admin: { updateUserById: async (_id: string, attrs: { app_metadata: Record<string, unknown> }) => { m.markers.push(attrs.app_metadata); return { error: null }; } } },
    rpc: async (fn: string) => {
      expect(fn).toBe("claim_crm_sync_lease");
      m.claims += 1;
      return m.lease === "error" ? { data: null, error: { code: "PGRST202" } } : { data: m.lease, error: null };
    },
    from: (table: string) => ({
      delete: () => ({ eq: async () => { expect(table).toBe("crm_sync_leases"); m.releases += 1; return { error: null }; } }),
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: m.profile, error: null }) }) }),
    }),
  },
}));
vi.mock("@/lib/signupLead", () => ({
  captureSignupLead: async (input: Record<string, unknown>) => {
    m.inputs.push(input);
    const next = m.results.shift() ?? { leadId: "lead-1", created: false, filled: [] };
    if (next instanceof Error) throw next;
    return next;
  },
}));

import { captureWithRetry, retryCrmSyncFor, retryPendingCrmSync } from "./crmSync";

const COMPLETE = { role: "operator", storefront_tenant_id: null, full_name: "Sam Synthetic", email: "sam@example.test", phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701" };
const INPUT = { email: "sam@example.test", fullName: "Sam Synthetic", phone: "(512) 555-0142", role: "operator", channel: "google" as const };

beforeEach(() => {
  m.results = [];
  m.inputs = [];
  m.markers = [];
  m.lease = true;
  m.claims = 0;
  m.releases = 0;
  m.profile = null;
});

describe("captureWithRetry", () => {
  it("marks the account for a retry when the CRM write fails, without throwing", async () => {
    m.results = [{ leadId: null, created: false, failed: true }];
    expect(await captureWithRetry("u1", INPUT)).toEqual({ created: false, ok: false });
    expect(Object.keys(m.markers[0])).toEqual(["crm_sync_pending"]);
    m.results = [new Error("network")];
    expect(await captureWithRetry("u1", INPUT)).toEqual({ created: false, ok: false });
  });

  it("writes no marker when the CRM write succeeds, and releases the lease", async () => {
    expect(await captureWithRetry("u1", INPUT)).toEqual({ created: false, ok: true });
    expect(m.markers).toEqual([]);
    expect([m.claims, m.releases]).toEqual([1, 1]);
  });

  it("never writes while another write for the account holds the lease; it is retried later", async () => {
    m.lease = false;
    expect(await captureWithRetry("u1", INPUT)).toEqual({ created: false, ok: false });
    expect(m.inputs).toEqual([]);
    expect(Object.keys(m.markers[0])).toEqual(["crm_sync_pending"]);
  });

  it("still writes the single registration lead when the lease cannot be checked", async () => {
    m.lease = "error";
    expect(await captureWithRetry("u1", INPUT)).toEqual({ created: false, ok: true });
    expect(m.inputs).toHaveLength(1);
    expect(m.releases).toBe(0);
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

  it("a retry never runs without the lease (busy or unavailable), so concurrent page loads cannot duplicate a lead", async () => {
    for (const lease of [false, "error"] as const) {
      m.lease = lease;
      await retryPendingCrmSync(user({ crm_sync_pending: "x" }), COMPLETE);
    }
    expect(m.inputs).toEqual([]);
    expect(m.markers).toEqual([]);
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

describe("retryCrmSyncFor", () => {
  it("reads nothing unless the account is marked", async () => {
    m.profile = COMPLETE;
    await retryCrmSyncFor({ id: "u1", email: "sam@example.test", app_metadata: {} });
    expect([m.claims, m.inputs.length]).toEqual([0, 0]);
  });

  it("retries a marked account from its saved profile", async () => {
    m.profile = COMPLETE;
    await retryCrmSyncFor({ id: "u1", email: "sam@example.test", app_metadata: { crm_sync_pending: "x" } });
    expect(m.inputs[0]).toMatchObject({ phone: "(512) 555-0142", address: "1 Synthetic Way" });
    expect(m.markers).toEqual([{ crm_sync_pending: null }]);
  });
});
