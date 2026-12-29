import { describe, expect, it } from "vitest";
import { journeyProgress, nextStep, percentOf } from "./progress";
import { context, evidence, NO_PREFS } from "./testkit";

const state = (p: ReturnType<typeof journeyProgress>, id: string) => p.steps.find((s) => s.id === id)?.state;

describe("S4-01C progress calculation", () => {
  it("guards division by zero and never exceeds 100", () => {
    expect(percentOf(0, 0)).toBe(0);
    expect(percentOf(3, 0)).toBe(0);
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(5, 4)).toBe(100);
  });

  it("a brand-new account starts with only the account step done", () => {
    const p = journeyProgress("obtain_financing", context(), NO_PREFS);
    expect(state(p, "account")).toBe("completed");
    expect(state(p, "apply")).toBe("not_started");
    expect(state(p, "decision")).toBe("unavailable");
    // The lender document step does not apply until the team requests it.
    expect(p.steps.find((s) => s.id === "document")?.applicable).toBe(false);
    expect(p.completed).toBe(1);
    expect(p.applicable).toBe(p.steps.filter((s) => s.applicable).length);
    expect(p.percent).toBe(percentOf(1, p.applicable));
    expect(p.status).toBe("in_progress");
  });

  it("separates financing submission from the decision", () => {
    const submitted = journeyProgress("obtain_financing", context({ evidence: evidence({ financing: { status: "submitted" } }) }), NO_PREFS);
    expect(state(submitted, "apply")).toBe("completed");
    expect(state(submitted, "decision")).toBe("awaiting_review");
    const approved = journeyProgress("obtain_financing", context({ evidence: evidence({ financing: { status: "approved" } }) }), NO_PREFS);
    expect(state(approved, "decision")).toBe("completed");
  });

  it("excludes skipped optional steps from both counts", () => {
    const before = journeyProgress("start_business", context(), NO_PREFS);
    const after = journeyProgress("start_business", context(), { acknowledged: {}, skipped: { "start_business:location_help": "t" } });
    expect(state(after, "location_help")).toBe("skipped");
    expect(after.applicable).toBe(before.applicable - 1);
    expect(after.completed).toBe(before.completed);
  });

  it("ignores skips of required steps", () => {
    const p = journeyProgress("start_business", context(), { acknowledged: {}, skipped: { "start_business:select_equipment": "t" } });
    expect(state(p, "select_equipment")).toBe("not_started");
  });

  it("lets a 'financing not needed' answer skip the optional financing step", () => {
    const p = journeyProgress("start_business", context(), { acknowledged: { financing_not_needed: "t" }, skipped: {} });
    expect(state(p, "financing")).toBe("skipped");
  });

  it("counts informational milestones as completed by the customer", () => {
    const p = journeyProgress("start_business", context(), { acknowledged: { learned_how_it_works: "t" }, skipped: {} });
    const learn = p.steps.find((s) => s.id === "learn");
    expect(learn?.state).toBe("completed");
    expect(learn?.completedBy).toBe("you");
    expect(learn?.canAcknowledge).toBe(true);
  });

  it("never completes an authoritative step from a customer milestone", () => {
    const p = journeyProgress("purchase_equipment", context(), { acknowledged: { reviewed_equipment: "t", reviewed_machines: "t", owns_equipment: "t" }, skipped: {} });
    expect(state(p, "purchase")).toBe("not_started");
    expect(p.steps.find((s) => s.id === "purchase")?.canAcknowledge).toBe(false);
  });

  it("completes the purchase step only from a confirmed purchase", () => {
    const p = journeyProgress("purchase_equipment", context({ evidence: evidence({ purchases: { confirmed: 1, openOrders: 1 } }) }), NO_PREFS);
    expect(state(p, "purchase")).toBe("completed");
    expect(p.steps.find((s) => s.id === "purchase")?.completedBy).toBe("records");
    expect(state(p, "track_order")).toBe("in_progress");
  });

  it("does not judge steps whose records failed to load", () => {
    const p = journeyProgress("obtain_financing", context({ evidence: evidence({ unavailable: ["financing"], financing: { status: "approved" } }) }), NO_PREFS);
    expect(state(p, "apply")).toBe("unavailable");
    expect(p.partial).toBe(true);
    expect(p.steps.find((s) => s.id === "apply")?.label).toMatch(/unavailable/i);
  });

  it("keeps locator tools locked until the account is approved", () => {
    const pending = journeyProgress("become_locator", context({ capabilities: ["locator_applicant"], kind: "locator", evidence: evidence({ locator: { state: "pending" } }) }), NO_PREFS);
    expect(state(pending, "apply")).toBe("completed");
    expect(state(pending, "approval")).toBe("awaiting_review");
    expect(state(pending, "tools")).toBe("unavailable");
    // Reading about the program is behind someone who already applied.
    expect(state(pending, "program")).toBe("completed");
    expect(pending.steps.find((x) => x.id === "program")?.completedBy).not.toBe("you");
    const fresh = journeyProgress("become_locator", context({ kind: "operator" }), NO_PREFS);
    expect(state(fresh, "program")).toBe("not_started");
    const supplier = journeyProgress("become_supplier", context({ kind: "supplier", evidence: evidence({ supplier: { status: "submitted" } }) }), NO_PREFS);
    expect(state(supplier, "program")).toBe("completed");
    const approved = journeyProgress("become_locator", context({ capabilities: ["locator_tools"], kind: "locator", evidence: evidence({ locator: { state: "approved" } }) }), NO_PREFS);
    expect(state(approved, "approval")).toBe("completed");
    expect(state(approved, "tools")).toBe("completed");
  });

  it("asks for action when a reviewer requests changes", () => {
    const p = journeyProgress("become_locator", context({ kind: "locator", evidence: evidence({ locator: { state: "changes_requested" } }) }), NO_PREFS);
    expect(state(p, "approval")).toBe("action_required");
    expect(p.status).toBe("action_required");
    expect(p.next?.id).toBe("approval");
  });

  it("maps listing review statuses without publishing anything", () => {
    const pending = journeyProgress("sell_equipment", context({ evidence: evidence({ listings: { submitted: 1, pending: 1 } }) }), NO_PREFS);
    expect(state(pending, "create")).toBe("completed");
    expect(state(pending, "review")).toBe("awaiting_review");
    const live = journeyProgress("sell_equipment", context({ evidence: evidence({ listings: { submitted: 1, live: 1 } }) }), NO_PREFS);
    expect(state(live, "review")).toBe("completed");
  });

  it("a vending request is open until an operator matches it", () => {
    const open = journeyProgress("get_vending_services", context({ kind: "business", evidence: evidence({ vendingRequests: { total: 1, open: 1, latestId: "r1" } }) }), NO_PREFS);
    expect(state(open, "request")).toBe("completed");
    expect(state(open, "track")).toBe("awaiting_review");
    expect(open.steps.find((s) => s.id === "track")?.href).toBe("/requests/r1");
  });

  it("reports a completed journey only when every applicable step is done", () => {
    const ev = evidence({ profile: { complete: true }, financing: { status: "approved" }, purchases: { confirmed: 1 } });
    const p = journeyProgress("obtain_financing", context({ evidence: ev }), { acknowledged: { reviewed_financing: "t" }, skipped: {} });
    expect(p.completed).toBe(p.applicable);
    expect(p.percent).toBe(100);
    expect(p.status).toBe("completed");
    expect(p.next).toBeNull();
  });

  it("prefers required steps over optional ones for the next step", () => {
    const p = journeyProgress("grow_business", context(), NO_PREFS);
    expect(p.next?.optional).toBe(false);
    expect(nextStep([])).toBeNull();
  });

  it("is deterministic", () => {
    const ctx = context({ evidence: evidence({ financing: { status: "reviewing" } }) });
    expect(journeyProgress("start_business", ctx, NO_PREFS)).toEqual(journeyProgress("start_business", ctx, NO_PREFS));
  });
});
