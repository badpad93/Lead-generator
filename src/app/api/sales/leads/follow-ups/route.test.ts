import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

/*
 * S4-01: the follow-up queue must show each sales user exactly the leads the
 * lead list shows them, filter due and never-contacted leads on the server,
 * and report exact counts. The lead list is checked too, since both routes
 * now share the same visibility helper.
 */
type Op = [string, ...unknown[]];
interface Recorded { table: string; ops: Op[] }

const state = vi.hoisted(() => ({
  user: { id: "rep-1", role: "sales" } as { id: string; role: string } | null,
  queries: [] as Array<{ table: string; ops: Array<[string, ...unknown[]]> }>,
}));

const DUE = [{ id: "d1", business_name: "Due Co", assigned_to: "rep-1", next_followup_at: "2026-12-10T06:00:00.000Z" }];
const FRESH = [{ id: "n1", business_name: "New Co", assigned_to: null, status: "new" }];

function has(rec: Recorded, op: Op): boolean {
  return rec.ops.some((o) => JSON.stringify(o) === JSON.stringify(op));
}

function resultFor(rec: Recorded) {
  if (rec.table === "profiles") return { data: [{ id: "rep-1", full_name: "Rep One", email: "rep@example.test" }], error: null };
  if (has(rec, ["eq", "status", "new"])) return { data: FRESH, count: 7, error: null };
  const head = rec.ops.find((o) => o[0] === "select")?.[2] as { head?: boolean } | undefined;
  if (head?.head) return { data: null, count: 3, error: null };
  return { data: DUE, count: 5, error: null };
}

function builder(table: string): unknown {
  const rec: Recorded = { table, ops: [] };
  state.queries.push(rec);
  const proxy: unknown = new Proxy({}, {
    get(_target, prop) {
      if (prop === "then") return (ok: (v: unknown) => unknown) => Promise.resolve(resultFor(rec)).then(ok);
      return (...args: unknown[]) => {
        rec.ops.push([String(prop), ...args]);
        return proxy;
      };
    },
  });
  return proxy;
}

vi.mock("@/lib/salesAuth", () => ({ getSalesUser: async () => state.user }));
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { from: (table: string) => builder(table) } }));
vi.mock("@/lib/locationAgreement", () => ({ createAndSendAgreement: async () => null }));

const WINDOW = { day_start: "2026-12-28T06:00:00.000Z", day_end: "2026-12-29T05:59:59.999Z", new_before: "2026-12-25T16:00:00.000Z" };
const queueReq = () => new NextRequest(`http://localhost/api/sales/leads/follow-ups?${new URLSearchParams(WINDOW)}`);
const listReq = () => new NextRequest("http://localhost/api/sales/leads");
const leadQueries = () => state.queries.filter((q) => q.table === "sales_leads");

beforeEach(() => {
  state.queries = [];
  state.user = { id: "rep-1", role: "sales" };
});

describe("GET /api/sales/leads/follow-ups", () => {
  it("refuses anyone who is not sales staff", async () => {
    state.user = null;
    const { GET } = await import("./route");
    expect((await GET(queueReq())).status).toBe(403);
    expect(state.queries).toHaveLength(0);
  });

  it("limits a rep to their own leads in every query", async () => {
    const { GET } = await import("./route");
    await GET(queueReq());
    expect(leadQueries()).toHaveLength(3);
    for (const q of leadQueries()) expect(has(q, ["eq", "assigned_to", "rep-1"])).toBe(true);
  });

  it("limits a sales manager to assigned leads", async () => {
    state.user = { id: "mgr-1", role: "sales_manager" };
    const { GET } = await import("./route");
    await GET(queueReq());
    for (const q of leadQueries()) {
      expect(has(q, ["not", "assigned_to", "is", null])).toBe(true);
      expect(q.ops.some((o) => o[0] === "eq" && o[1] === "assigned_to")).toBe(false);
    }
  });

  it("lets leadership see every lead", async () => {
    state.user = { id: "dir-1", role: "director_of_sales" };
    const { GET } = await import("./route");
    await GET(queueReq());
    for (const q of leadQueries()) expect(q.ops.some((o) => o[1] === "assigned_to")).toBe(false);
  });

  it("filters due and never-contacted leads on the server", async () => {
    const { GET } = await import("./route");
    await GET(queueReq());
    const [due, overdue, fresh] = leadQueries();
    expect(has(due, ["not", "status", "in", "(unqualified,lost)"])).toBe(true);
    expect(has(due, ["lte", "next_followup_at", WINDOW.day_end])).toBe(true);
    expect(has(due, ["order", "next_followup_at", { ascending: true }])).toBe(true);
    expect(has(overdue, ["lt", "next_followup_at", WINDOW.day_start])).toBe(true);
    expect(has(fresh, ["eq", "status", "new"])).toBe(true);
    expect(has(fresh, ["is", "last_contacted_at", null])).toBe(true);
    expect(has(fresh, ["is", "next_followup_at", null])).toBe(true);
    expect(has(fresh, ["lte", "created_at", WINDOW.new_before])).toBe(true);
  });

  it("returns the lists, exact counts and the rep's name", async () => {
    const { GET } = await import("./route");
    const body = await (await GET(queueReq())).json();
    expect(body.counts).toEqual({ overdue: 3, dueToday: 2, notContacted: 7 });
    expect(body.due[0]).toMatchObject({ id: "d1", assigned_profile: { full_name: "Rep One" } });
    expect(body.notContacted[0]).toMatchObject({ id: "n1", assigned_profile: null });
    expect(body.limit).toBe(200);
  });
});

describe("GET /api/sales/leads keeps the same visibility", () => {
  it.each([
    ["sales", ["eq", "assigned_to", "rep-1"]],
    ["sales_manager", ["not", "assigned_to", "is", null]],
  ] as const)("%s is narrowed", async (role, op) => {
    state.user = { id: "rep-1", role };
    const { GET } = await import("../route");
    await GET(listReq());
    expect(has(leadQueries()[0], [...op])).toBe(true);
  });

  it("admin sees every lead", async () => {
    state.user = { id: "admin-1", role: "admin" };
    const { GET } = await import("../route");
    await GET(listReq());
    expect(leadQueries()[0].ops.some((o) => o[1] === "assigned_to")).toBe(false);
  });
});
