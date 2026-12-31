import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  user: { id: "u-1", email: "owner@example.test", user_metadata: {} } as Record<string, unknown> | null,
  save: vi.fn(),
  record: vi.fn(),
  note: vi.fn(),
  profilesWritten: vi.fn(),
}));

// S4-01E: the contact gate is covered in contactGate tests; open by default here.
const contactGate = vi.hoisted(() => ({ blocked: false }));
vi.mock("@/lib/registration/contactGateApi", () => ({
  contactRequiredResponse: async () =>
    contactGate.blocked ? Response.json({ code: "CONTACT_REQUIRED", redirect: "/complete-account" }, { status: 403 }) : null,
}));
vi.mock("@/lib/apiAuth", () => ({ getAuthUserFromRequest: async () => mocks.user }));
vi.mock("@/lib/capabilities/server", () => ({ getCapabilities: async () => ({ kind: "operator", capabilities: ["operator_tools"], locatorState: null }) }));
vi.mock("@/lib/journeys/server/preferencesStore", () => ({ savePreferenceAction: mocks.save }));
vi.mock("@/lib/journeys/server/guideData", () => ({ loadGoalState: async () => ({ goals: { active: [] }, canSave: true }) }));
vi.mock("@/lib/experience/onboarding", () => ({ recordOnboarding: mocks.record, noteGoalsOnLead: mocks.note }));
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { from: () => ({ update: mocks.profilesWritten }) } }));

import { GET, POST } from "./route";

function post(body: unknown) {
  return POST(new NextRequest("https://example.test/api/account/journey", { method: "POST", body: JSON.stringify(body) }));
}

describe("POST /api/account/journey", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    contactGate.blocked = false;
    mocks.user = { id: "u-1", email: "owner@example.test", user_metadata: {} };
    mocks.save.mockImplementation(async (_id: string, action: { type: string; goals?: string[] }) => ({
      ok: true, prefs: { activeGoals: action.goals ?? [], primaryGoal: null, retiredGoals: [], acknowledged: {}, skipped: {}, version: 1 },
    }));
  });

  it("requires a signed-in account", async () => {
    mocks.user = null;
    expect((await post({ type: "dismiss_checklist" })).status).toBe(401);
    expect((await GET(new NextRequest("https://example.test/api/account/journey"))).status).toBe(401);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("S4-01E: saves nothing for an account without complete contact details", async () => {
    contactGate.blocked = true;
    expect((await post({ type: "set_goals", goals: ["become_locator"], primary: null })).status).toBe(403);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("rejects unknown actions, goals and role changes", async () => {
    for (const body of [{ type: "set_role", role: "admin" }, { type: "set_goals", goals: ["admin"] }, { type: "acknowledge", milestone: "financing_approved" }, null]) {
      expect((await post(body)).status).toBe(400);
    }
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("saves to the session account only, ignoring any id in the body", async () => {
    const res = await post({ type: "set_goals", goals: ["become_locator"], primary: "become_locator", user_id: "someone-else" });
    expect(res.status).toBe(200);
    expect(mocks.save).toHaveBeenCalledWith("u-1", { type: "set_goals", goals: ["become_locator"], primary: "become_locator" });
  });

  it("choosing goals never changes the role or starts an application", async () => {
    await post({ type: "set_goals", goals: ["become_locator", "become_supplier"], primary: null });
    expect(mocks.profilesWritten).not.toHaveBeenCalled();
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ id: "u-1" }), "onboarding_completed_at", null);
    expect(mocks.note).toHaveBeenCalledTimes(1);
  });

  it("remembers 'Skip for Now' and keeps the original intent", async () => {
    await post({ type: "skip_personalization", intent: "financing" });
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ id: "u-1" }), "onboarding_skipped_at", "financing");
    expect(mocks.note).not.toHaveBeenCalled();
  });

  it("does not touch the CRM for step-level changes", async () => {
    await post({ type: "acknowledge", milestone: "learned_how_it_works" });
    expect(mocks.note).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("S4-01D: saves experience answers without touching the CRM, roles or records", async () => {
    const res = await post({ type: "set_experience", facts: { owns_equipment: true, operating_business: true } });
    expect(res.status).toBe(200);
    expect(mocks.save).toHaveBeenCalledWith("u-1", { type: "set_experience", facts: { owns_equipment: true, operating_business: true } });
    expect(mocks.note).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
    expect(mocks.profilesWritten).not.toHaveBeenCalled();
  });

  it("S4-01D: refuses experience answers that aren't one of the four facts", async () => {
    for (const facts of [{ approved_operator: true }, { owns_equipment: "yes" }, ["owns_equipment"]]) {
      expect((await post({ type: "set_experience", facts })).status).toBe(400);
    }
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("passes storage errors through without side effects", async () => {
    mocks.save.mockResolvedValueOnce({ ok: false, status: 503, error: "Saving goals is temporarily unavailable." });
    const res = await post({ type: "set_goals", goals: ["coffee_services"], primary: null });
    expect(res.status).toBe(503);
    expect(mocks.note).not.toHaveBeenCalled();
    expect(res.headers.get("cache-control")).toContain("no-store");
  });
});
