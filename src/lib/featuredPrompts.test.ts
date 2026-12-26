import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/* REV-02: no customer screen offers a featured subscription that cannot be bought. */
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("featured subscription prompts are gone", () => {
  it.each([
    "src/app/dashboard/page.tsx", "src/app/dashboard/LegacyDashboard.tsx", "src/app/dashboard/home/OperatorHome.tsx",
    "src/app/browse-operators/page.tsx", "src/app/become-featured/page.tsx",
  ])("%s has no purchase prompt", (file) => {
    const src = read(file);
    expect(src).not.toMatch(/\$29\.99/);
    // At most the status lookup (GET); no subscribe/cancel calls.
    expect(src.split("/api/featured-subscription").length - 1).toBeLessThanOrEqual(1);
    expect(src).not.toContain('href="/become-featured"');
  });

  it("old links land on the operator directory", () => {
    expect(read("src/app/become-featured/page.tsx")).toContain('permanentRedirect("/browse-operators")');
  });

  it("featured operators still see their status (new home and the legacy dashboard)", () => {
    expect(read("src/app/dashboard/home/OperatorHome.tsx")).toContain("Featured Operator");
    expect(read("src/app/dashboard/LegacyDashboard.tsx")).toContain("Featured Operator");
  });
});
