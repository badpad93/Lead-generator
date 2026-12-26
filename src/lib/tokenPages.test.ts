import { describe, it, expect } from "vitest";
import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { isTokenPage, TOKEN_PAGE_PREFIXES } from "./tokenPages";

const APP = join(process.cwd(), "src", "app");

/** Every page route directory named [token] (API routes excluded). */
function tokenPageRoutes(dir = APP): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === "api") continue;
    const full = join(dir, entry.name);
    if (entry.name === "[token]") out.push(`/${relative(APP, full).split(sep).join("/")}`);
    out.push(...tokenPageRoutes(full));
  }
  return out;
}

describe("REG-06 token page list", () => {
  const routes = tokenPageRoutes();

  it("finds the token pages in the app", () => {
    expect(routes.length).toBeGreaterThanOrEqual(12);
  });

  it.each(routes)("%s is covered (add new [token] pages to TOKEN_PAGE_PREFIXES)", (route) => {
    expect(isTokenPage(route.replace("[token]", "a1b2c3d4"))).toBe(true);
  });

  it("every listed prefix still has a page (no stale entries)", () => {
    for (const prefix of TOKEN_PAGE_PREFIXES) {
      expect(routes.some((r) => `${r.replace("[token]", "")}` === prefix), prefix).toBe(true);
    }
  });

  it("the bare prefix, API routes and unrelated pages are not token pages", () => {
    expect(isTokenPage("/agreements/")).toBe(false);
    expect(isTokenPage("/api/agreements/token/abc")).toBe(false);
    expect(isTokenPage("/dashboard")).toBe(false);
    expect(isTokenPage("/coffee/orders/abc")).toBe(false);
  });
});
