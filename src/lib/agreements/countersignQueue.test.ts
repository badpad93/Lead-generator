import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { loadCountersignQueues, PROVIDER_PENDING_STATUS } from "./countersignQueue";

type Filter = [string, string, unknown];
function fakeDb(counts: Record<string, number>, failOn?: string) {
  const queries: { table: string; filters: Filter[]; head: boolean }[] = [];
  const db = {
    from: (table: string) => {
      const q = { table, filters: [] as Filter[], head: false };
      queries.push(q);
      const chain = {
        select: (_cols: string, opts: { head?: boolean }) => {
          q.head = opts.head === true;
          return chain;
        },
        eq: (col: string, val: unknown) => {
          q.filters.push(["eq", col, val]);
          return chain;
        },
        is: (col: string, val: unknown) => {
          q.filters.push(["is", col, val]);
          return chain;
        },
        then: (resolve: (r: unknown) => void) => {
          const type = q.filters.find((f) => f[1] === "agreement_type")?.[2] as string;
          resolve(type === failOn ? { count: null, error: { code: "57014" } } : { count: counts[type] ?? null, error: null });
        },
      };
      return chain;
    },
  };
  return { db: db as never, queries };
}

describe("loadCountersignQueues", () => {
  it("counts each queue with the state its countersign button needs, and links to it", async () => {
    const { db, queries } = fakeDb({ placement_provider: 2, coffee_supply: 3, machine_purchase: 1 });
    const queues = await loadCountersignQueues(db);
    expect(queues.map((q) => [q.key, q.count, q.href])).toEqual([
      ["placement_provider", 2, "/admin/marketplace/agreements"],
      ["coffee_supply", 3, "/admin/coffee/agreements"],
      ["machine_purchase", 1, "/sales/agreements?status=partially_signed&type=machine_purchase"],
      ["location_placement", 0, "/sales/agreements?status=partially_signed&type=location_placement"],
    ]);
    expect(queries.every((q) => q.head)).toBe(true);
    expect(queries[0]).toMatchObject({ table: "user_agreements", filters: [["eq", "agreement_type", "placement_provider"], ["eq", "status", PROVIDER_PENDING_STATUS]] });
    expect(queries[2]).toMatchObject({
      table: "purchase_agreements",
      filters: [["eq", "agreement_type", "machine_purchase"], ["eq", "agreement_status", "partially_signed"], ["is", "apex_signed_at", null]],
    });
  });

  it("fails rather than reporting an empty queue when a count cannot be read", async () => {
    await expect(loadCountersignQueues(fakeDb({}, "coffee_supply").db)).rejects.toThrow("coffee_supply count failed");
  });
});

describe("every countersign queue is reachable from the admin screens", () => {
  const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");

  it("links the placement provider queue from the marketplace menu and the coffee queue from the coffee page", () => {
    expect(read("src/app/admin/marketplace/layout.tsx")).toContain('href: "/admin/marketplace/agreements"');
    expect(read("src/app/admin/coffee/page.tsx")).toContain('href="/admin/coffee/agreements"');
  });

  it("shows the banner on the admin panel", () => {
    expect(read("src/app/admin/page.tsx")).toContain("<CountersignQueueBanner />");
  });

  it("lets the CRM list open pre-filtered from the banner's links", () => {
    const list = read("src/app/sales/agreements/page.tsx");
    expect(list).toContain("filtersFromUrl(window.location.search)");
    expect(list).toContain('{ value: "partially_signed", label: "Partially Signed" }');
  });
});
