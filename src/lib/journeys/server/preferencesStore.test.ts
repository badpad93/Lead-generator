import { beforeEach, describe, expect, it, vi } from "vitest";

/** A tiny in-memory stand-in for the customer_journey_preferences table. */
const db = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  failRead: false,
  /** Simulate another writer bumping the version between our read and write. */
  raceOnce: false,
  writes: [] as string[],
}));

vi.mock("@/lib/supabaseAdmin", () => {
  function select() {
    const filters: Record<string, unknown> = {};
    const q = {
      eq(col: string, v: unknown) { filters[col] = v; return q; },
      limit: async () => (db.failRead ? { data: null, error: { code: "42P01" } } : { data: [...db.rows.values()].filter((r) => r.user_id === filters.user_id), error: null }),
    };
    return q;
  }
  function update(patch: Record<string, unknown>) {
    const filters: Record<string, unknown> = {};
    const q = {
      eq(col: string, v: unknown) { filters[col] = v; return q; },
      select: async () => {
        const row = db.rows.get(String(filters.user_id));
        if (db.raceOnce && row) { row.version = Number(row.version) + 1; db.raceOnce = false; }
        if (!row || row.version !== filters.version) return { data: [], error: null };
        Object.assign(row, patch);
        db.writes.push(`update:${String(filters.user_id)}`);
        return { data: [{ version: row.version }], error: null };
      },
    };
    return q;
  }
  async function insert(row: Record<string, unknown>) {
    if (db.rows.has(String(row.user_id))) return { error: { code: "23505" } };
    db.rows.set(String(row.user_id), { ...row });
    db.writes.push(`insert:${String(row.user_id)}`);
    return { error: null };
  }
  return { supabaseAdmin: { from: () => ({ select, update, insert }) } };
});

import { loadPreferences, savePreferenceAction } from "./preferencesStore";

const A = "a0000000-0000-0000-0000-00000000000a";
const B = "b0000000-0000-0000-0000-00000000000b";

describe("S4-01C preference persistence", () => {
  beforeEach(() => {
    db.rows.clear();
    db.failRead = false;
    db.raceOnce = false;
    db.writes = [];
  });

  it("creates the row on first save and updates it by version afterwards", async () => {
    const first = await savePreferenceAction(A, { type: "set_goals", goals: ["obtain_financing"], primary: null });
    expect(first).toMatchObject({ ok: true, prefs: { activeGoals: ["obtain_financing"], primaryGoal: "obtain_financing", version: 1 } });
    const second = await savePreferenceAction(A, { type: "add_goal", goal: "purchase_equipment" });
    expect(second).toMatchObject({ ok: true, prefs: { activeGoals: ["obtain_financing", "purchase_equipment"], version: 2 } });
    expect(db.writes).toEqual([`insert:${A}`, `update:${A}`]);
    expect((await loadPreferences(A)).prefs?.activeGoals).toEqual(["obtain_financing", "purchase_equipment"]);
  });

  it("re-applies a change on top of a concurrent write instead of losing it", async () => {
    await savePreferenceAction(A, { type: "set_goals", goals: ["start_business", "coffee_services"], primary: null });
    db.raceOnce = true;
    const r = await savePreferenceAction(A, { type: "set_primary", goal: "coffee_services" });
    expect(r).toMatchObject({ ok: true, prefs: { primaryGoal: "coffee_services" } });
    expect(db.rows.get(A)?.primary_goal).toBe("coffee_services");
  });

  it("only ever writes the caller's own row", async () => {
    await savePreferenceAction(A, { type: "set_goals", goals: ["become_supplier"], primary: null });
    await savePreferenceAction(B, { type: "set_goals", goals: ["coffee_services"], primary: null });
    expect((await loadPreferences(A)).prefs?.activeGoals).toEqual(["become_supplier"]);
    expect((await loadPreferences(B)).prefs?.activeGoals).toEqual(["coffee_services"]);
  });

  it("rejects invalid changes without writing", async () => {
    const r = await savePreferenceAction(A, { type: "skip_step", goal: "purchase_equipment", step: "purchase" });
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(db.writes).toEqual([]);
  });

  it("reports storage that is not available (e.g. before the migration) as 503 and reads as empty", async () => {
    db.failRead = true;
    expect(await loadPreferences(A)).toEqual({ prefs: null, available: false, updatedAt: null });
    expect(await savePreferenceAction(A, { type: "dismiss_checklist" })).toMatchObject({ ok: false, status: 503 });
  });
});
