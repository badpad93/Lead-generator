import { describe, it, expect } from "vitest";
import {
  leadScopeFor, oneBusinessDayBefore, startOfLocalDay, endOfLocalDay, localFollowUpWindow,
  resolveFollowUpWindow, followUpQuery, dueLabel, isoToDateInput, dateInputToIso,
} from "./followUps";

// Dates are built in local time so the tests hold in any time zone.
const at = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h);

describe("leadScopeFor mirrors the lead list visibility", () => {
  it.each(["admin", "director_of_sales", "market_leader"] as const)("%s sees every lead", (role) => {
    expect(leadScopeFor({ id: "u1", role })).toEqual({ kind: "all" });
  });
  it("a sales manager sees assigned leads only", () => {
    expect(leadScopeFor({ id: "u1", role: "sales_manager" })).toEqual({ kind: "assigned" });
  });
  it("a rep sees only their own leads", () => {
    expect(leadScopeFor({ id: "rep-1", role: "sales" })).toEqual({ kind: "own", userId: "rep-1" });
  });
});

describe("oneBusinessDayBefore", () => {
  it.each([
    ["Tuesday", at(2026, 12, 29), at(2026, 12, 28)],
    ["Monday", at(2026, 12, 28), at(2026, 12, 25)],
    ["Sunday", at(2026, 12, 27), at(2026, 12, 25)],
    ["Saturday", at(2026, 12, 26), at(2026, 12, 25)],
  ])("steps back from %s to the previous weekday at the same time", (_day, now, expected) => {
    const got = oneBusinessDayBefore(now);
    expect([got.getFullYear(), got.getMonth(), got.getDate(), got.getHours()])
      .toEqual([expected.getFullYear(), expected.getMonth(), expected.getDate(), expected.getHours()]);
  });
});

describe("local day bounds", () => {
  it("covers the whole calendar day", () => {
    const now = at(2026, 12, 28, 15);
    expect(startOfLocalDay(now).getTime()).toBe(at(2026, 12, 28, 0).getTime());
    expect(endOfLocalDay(now).getTime()).toBe(at(2026, 12, 29, 0).getTime() - 1);
  });
  it("localFollowUpWindow serializes the viewer's day and cutoff", () => {
    const w = localFollowUpWindow(at(2026, 12, 29));
    expect(w.dayStart).toBe(at(2026, 12, 29, 0).toISOString());
    expect(w.newBefore).toBe(at(2026, 12, 28).toISOString());
    expect(new URLSearchParams(followUpQuery(w)).get("day_end")).toBe(w.dayEnd);
  });
});

describe("resolveFollowUpWindow", () => {
  const now = at(2026, 12, 29);
  const fallback = localFollowUpWindow(now);

  it("keeps a valid window from the caller", () => {
    const w = { dayStart: "2026-12-29T06:00:00.000Z", dayEnd: "2026-12-30T05:59:59.999Z", newBefore: "2026-12-28T16:00:00.000Z" };
    expect(resolveFollowUpWindow(new URLSearchParams(followUpQuery(w)), now)).toEqual(w);
  });
  it("falls back to the server's day when values are missing or invalid", () => {
    expect(resolveFollowUpWindow(new URLSearchParams(), now)).toEqual(fallback);
    expect(resolveFollowUpWindow(new URLSearchParams("day_start=nope&day_end=x&new_before=y"), now)).toEqual(fallback);
  });
  it("rejects an inverted day", () => {
    const params = new URLSearchParams({ day_start: "2026-12-30T00:00:00Z", day_end: "2026-12-29T00:00:00Z" });
    const w = resolveFollowUpWindow(params, now);
    expect([w.dayStart, w.dayEnd]).toEqual([fallback.dayStart, fallback.dayEnd]);
  });
  it("normalizes accepted values to ISO strings", () => {
    const params = new URLSearchParams({ day_start: "2026-12-29T00:00:00Z", day_end: "2026-12-29T23:59:59Z" });
    expect(resolveFollowUpWindow(params, now).dayStart).toBe("2026-12-29T00:00:00.000Z");
  });
});

describe("dueLabel", () => {
  const dayStart = at(2026, 12, 28, 0);
  it("marks earlier days overdue", () => {
    expect(dueLabel(at(2026, 12, 10, 0).toISOString(), dayStart)).toMatchObject({ overdue: true });
    expect(dueLabel(at(2026, 12, 10, 0).toISOString(), dayStart).text).toMatch(/^Overdue · /);
  });
  it("shows today's follow-ups as due today", () => {
    expect(dueLabel(at(2026, 12, 28, 0).toISOString(), dayStart)).toEqual({ text: "Due today", overdue: false });
  });
});

describe("follow-up date input", () => {
  it("stores the start of the chosen local day and reads it back", () => {
    const iso = dateInputToIso("2027-01-05");
    expect(iso).toBe(at(2027, 1, 5, 0).toISOString());
    expect(isoToDateInput(iso)).toBe("2027-01-05");
  });
  it("treats empty or malformed input as no follow-up", () => {
    expect(dateInputToIso("")).toBeNull();
    expect(dateInputToIso("05/01/2027")).toBeNull();
    expect(isoToDateInput(null)).toBe("");
    expect(isoToDateInput("not a date")).toBe("");
  });
});
