import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { buildGuide } from "@/lib/journeys/guide";
import { EMPTY_PREFERENCES } from "@/lib/journeys/preferences";
import { evidence } from "@/lib/journeys/testkit";

const mocks = vi.hoisted(() => ({
  viewer: null as Record<string, unknown> | null,
  lead: null as Record<string, unknown> | null,
  profile: null as Record<string, unknown> | null,
  writes: vi.fn(),
  loadGuide: vi.fn(),
}));

vi.mock("@/lib/salesAuth", () => ({ getSalesUser: async () => mocks.viewer }));
vi.mock("@/lib/capabilities/server", () => ({ loadCapabilityFacts: async () => ({ facts: {} }) }));
vi.mock("@/lib/capabilities/model", async (orig) => ({ ...(await orig<object>()), resolveCapabilities: () => ({ kind: "operator", capabilities: ["operator_tools"], locatorState: null }) }));
vi.mock("@/lib/journeys/server/guideData", () => ({ loadGuideForSubject: mocks.loadGuide }));
vi.mock("@/lib/supabaseAdmin", () => {
  const table = (name: string) => ({
    select: () => ({
      eq: () => ({ single: async () => ({ data: name === "sales_leads" ? mocks.lead : null, error: mocks.lead ? null : { code: "PGRST116" } }) }),
      ilike: () => ({ limit: async () => ({ data: mocks.profile ? [mocks.profile] : [], error: null }) }),
    }),
    update: mocks.writes,
    insert: mocks.writes,
    upsert: mocks.writes,
    delete: mocks.writes,
  });
  return {
    supabaseAdmin: {
      from: table,
      auth: { admin: { getUserById: async (id: string) => ({ data: { user: { id, email: "customer@example.test", user_metadata: {} } } }) } },
    },
  };
});

import { GET } from "./route";

const call = () => GET(new NextRequest("https://example.test/api/sales/leads/lead-1/customer-goals"), { params: Promise.resolve({ id: "lead-1" }) });

describe("GET /api/sales/leads/[id]/customer-goals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.viewer = { id: "rep-1", role: "sales" };
    mocks.lead = { id: "lead-1", email: "Customer@Example.test", assigned_to: "rep-1" };
    mocks.profile = { id: "cust-1", email: "customer@example.test" };
    const prefs = { ...EMPTY_PREFERENCES, activeGoals: ["obtain_financing" as const], primaryGoal: "obtain_financing" as const, goalsUpdatedAt: "t" };
    const guide = buildGuide({ prefs, legacyInterests: undefined, signupIntent: null, signupNext: null, evidence: evidence({ financing: { status: "submitted" } }), kind: "operator", capabilities: new Set(["operator_tools"]) });
    mocks.loadGuide.mockResolvedValue({ guide, lastActivityAt: "2026-12-20T00:00:00Z" });
  });

  it("refuses non-sales users and reps who do not own the lead", async () => {
    mocks.viewer = null;
    expect((await call()).status).toBe(403);
    mocks.viewer = { id: "rep-2", role: "sales" };
    expect((await call()).status).toBe(403);
    expect(mocks.loadGuide).not.toHaveBeenCalled();
  });

  it("returns 404 for a missing lead", async () => {
    mocks.lead = null;
    expect((await call()).status).toBe(404);
  });

  it("says when no account uses the lead's email", async () => {
    mocks.profile = null;
    expect(await (await call()).json()).toEqual({ account: false });
  });

  it("returns the dashboard's own goal summary, read-only and without answers", async () => {
    const res = await call();
    const body = await res.json();
    expect(body).toMatchObject({ account: true, primary: "Obtain Financing", lastActivityAt: "2026-12-20T00:00:00Z" });
    expect(body.journeys[0]).toMatchObject({ goal: "obtain_financing", primary: true });
    expect(body.journeys[0].completed).toBeLessThanOrEqual(body.journeys[0].applicable);
    expect(mocks.loadGuide).toHaveBeenCalledWith(expect.objectContaining({ id: "cust-1" }), expect.anything());
    expect(mocks.writes).not.toHaveBeenCalled();
    expect(JSON.stringify(body)).not.toMatch(/income|citizenship|bankrupt|lien|judgment/i);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("managers see team-assigned leads", async () => {
    mocks.viewer = { id: "mgr-1", role: "sales_manager" };
    expect((await call()).status).toBe(200);
  });
});
