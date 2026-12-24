import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/*
 * SEC-12 guard: every route under src/app/api/sales whose path has a dynamic
 * segment ([id], [locId], ...) must call assertCanAccess once per exported
 * handler, or be on the explicit allowlist below with the reason and the
 * existing check it relies on. A new unscoped detail route fails this test.
 */
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SALES = join(ROOT, "src/app/api/sales");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return name === "route.ts" ? [p] : [];
  });
}

/** route (relative to src/app/api/sales) → [reason, substring proving the check] */
const ALLOWLIST: Record<string, [string, string]> = {
  "agreements/[id]/apex-sign/route.ts": ["admin / director_of_sales only", 'user.role !== "director_of_sales"'],
  "agreements/[id]/supersede/route.ts": ["elevated roles only", "isElevatedRole(user.role)"],
  "call-lists/[id]/route.ts": ["elevated roles only (PATCH/DELETE)", "!isElevatedRole(user.role)"],
  "orders/[id]/commission/route.ts": ["platform admin only", "getAdminUserId"],
  "orders/[id]/send-to-workflow/route.ts": ["admin only", 'user.role !== "admin"'],
  "orders/[id]/attributions/route.ts": ["inline lead-owner / elevated check", "isLeadOwner"],
  "leads/[id]/activity/route.ts": ["scoped with canRepSeeLead", "canRepSeeLead("],
  "users/[id]/route.ts": ["admin only (sales user management)", 'user.role !== "admin"'],
  "resources/[id]/send/route.ts": [
    "shared sales-collateral library: every sales user may send any resource (list is unscoped by design)",
    "getSalesUser(req)",
  ],
};

const routes = walk(SALES)
  .map((p) => relative(SALES, p).split("\\").join("/"))
  .filter((r) => r.includes("["))
  .sort();

describe("SEC-12: sales detail/mutation routes are record-scoped", () => {
  it("finds the dynamic sales routes", () => {
    expect(routes.length).toBeGreaterThan(40);
  });

  for (const r of routes) {
    it(r, () => {
      const src = readFileSync(join(SALES, r), "utf8");
      if (ALLOWLIST[r]) {
        expect(src).toContain(ALLOWLIST[r][1]);
        return;
      }
      const handlers = (src.match(/export async function (GET|POST|PATCH|PUT|DELETE)\b/g) || []).length;
      const checks = (src.match(/await (assertCanAccess\(user|gateSalesRecord\(await getSalesUser\(req\)), "(lead|order|agreement|account|deal)"/g) || []).length;
      expect(handlers).toBeGreaterThan(0);
      expect(checks).toBeGreaterThanOrEqual(handlers);
    });
  }

  it("allowlist has no stale entries", () => {
    for (const r of Object.keys(ALLOWLIST)) expect(routes).toContain(r);
  });

  it("agreements list applies the same agreement rule", () => {
    const src = readFileSync(join(SALES, "agreements/route.ts"), "utf8");
    expect(src).toContain("canAccessAgreement(");
  });
});
