import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";

/**
 * SEC-18: scheduled jobs fail closed. Behavioural tests of the shared
 * helper and of the two routes that used to allow-all when CRON_SECRET was
 * unset, plus a guard that every cron route goes through the helper.
 */

// Any route that gets past the gate would touch the database; make that loud.
const dbTouched = vi.fn();
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: new Proxy(
    {},
    {
      get() {
        dbTouched();
        throw new Error("database must not be touched by an unauthorized cron call");
      },
    },
  ),
}));
vi.mock("@/lib/workflows/notifications", () => ({ dispatchNotification: vi.fn() }));
vi.mock("@/lib/locationAgreementEmail", () => ({ sendLocationAgreementEmail: vi.fn(), sendListingExpiredEmail: vi.fn() }));
vi.mock("@/lib/digestEmail", () => ({ sendOperatorDigestEmail: vi.fn() }));

import { checkCronAuth, requireCron, isCronAuthorized, safeEqual } from "./cronAuth";

const ORIGINAL = process.env.CRON_SECRET;
const SECRET = "test-cron-secret-synthetic";

function req(url: string, auth?: string) {
  return new NextRequest(url, { headers: auth ? { authorization: auth } : {} });
}

beforeEach(() => {
  dbTouched.mockClear();
});
afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = ORIGINAL;
});

describe("cronAuth helper", () => {
  it("fails closed (500) when CRON_SECRET is unset, even with a header", async () => {
    delete process.env.CRON_SECRET;
    expect(checkCronAuth(req("https://x.test/api/cron/a", "Bearer anything"))).toBe("misconfigured");
    expect(checkCronAuth(req("https://x.test/api/cron/a", "Bearer "))).toBe("misconfigured");
    const res = requireCron(req("https://x.test/api/cron/a"));
    expect(res?.status).toBe(500);
  });

  it("accepts only the exact Bearer header", () => {
    process.env.CRON_SECRET = SECRET;
    expect(requireCron(req("https://x.test/api/cron/a", `Bearer ${SECRET}`))).toBeNull();
    expect(isCronAuthorized(req("https://x.test/api/cron/a", `Bearer ${SECRET}`))).toBe(true);
    expect(requireCron(req("https://x.test/api/cron/a", `Bearer ${SECRET}x`))?.status).toBe(401);
    expect(requireCron(req("https://x.test/api/cron/a", SECRET))?.status).toBe(401);
    expect(requireCron(req("https://x.test/api/cron/a"))?.status).toBe(401);
  });

  it("ignores a secret in the query string", () => {
    process.env.CRON_SECRET = SECRET;
    expect(requireCron(req(`https://x.test/api/cron/a?secret=${SECRET}`))?.status).toBe(401);
  });

  it("safeEqual compares correctly", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("cron routes that used to fail open", () => {
  const routes = [
    "@/app/api/cron/workflows/due-soon/route",
    "@/app/api/cron/inventory-digest/route",
    "@/app/api/cron/verification-reminders/route",
    "@/app/api/digest/send/route",
  ];

  for (const path of routes) {
    it(`${path}: 500 without CRON_SECRET, 401 with ?secret=, no DB access`, async () => {
      const mod = (await import(path)) as { GET: (r: NextRequest) => Promise<Response> };
      delete process.env.CRON_SECRET;
      expect((await mod.GET(req("https://x.test/api/cron/x"))).status).toBe(500);
      process.env.CRON_SECRET = SECRET;
      expect((await mod.GET(req(`https://x.test/api/cron/x?secret=${SECRET}`))).status).toBe(401);
      expect((await mod.GET(req("https://x.test/api/cron/x", "Bearer wrong"))).status).toBe(401);
      expect(dbTouched).not.toHaveBeenCalled();
    });
  }
});

describe("every cron route uses the shared helper", () => {
  function walk(dir: string, out: string[] = []): string[] {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p, out);
      else if (n === "route.ts") out.push(p);
    }
    return out;
  }
  const root = process.cwd();
  const cronRoutes = walk(join(root, "src/app/api/cron"));
  const vercel = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8")) as { crons: { path: string }[] };
  const scheduled = vercel.crons.map((c) => join(root, "src/app", c.path.split("?")[0], "route.ts"));
  const all = Array.from(new Set([...cronRoutes, ...scheduled]));

  it("finds the cron routes", () => {
    expect(all.length).toBeGreaterThanOrEqual(8);
  });

  for (const p of all) {
    it(`${p.slice(root.length + 1)} gates on @/lib/cronAuth and never reads ?secret=`, () => {
      const src = readFileSync(p, "utf8");
      expect(src).toMatch(/from "@\/lib\/cronAuth"/);
      expect(src).not.toMatch(/searchParams\.get\(["']secret["']\)/);
      expect(src).not.toMatch(/process\.env\.CRON_SECRET/);
    });
  }
});
