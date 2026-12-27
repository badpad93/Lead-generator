import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { PUBLIC_PAGE_METADATA, privatePageMetadata, publicPageMetadata } from "./pageMetadata";

const APP = join(process.cwd(), "src", "app");
const read = (rel: string) => readFileSync(join(APP, rel), "utf8");
const routeFiles = (route: string) =>
  ["page.tsx", "layout.tsx"].map((f) => join(route.slice(1), f)).filter((f) => existsSync(join(APP, f)));

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return walk(full);
    return /\.(tsx?|mts)$/.test(name) && !/\.test\./.test(name) ? [full] : [];
  });
}

/** Title lines in a file that end with the brand the layout template adds anyway. */
function brandedTitles(file: string): string[] {
  const lines = readFileSync(file, "utf8").split("\n");
  return lines.filter((line) => /^\s*title: *["`][^"`]*\| Vending Connector["`]/.test(line)).map((line) => `${file.replace(APP, "")}: ${line.trim()}`);
}

describe("public page metadata", () => {
  const entries = Object.entries(PUBLIC_PAGE_METADATA);

  it("each page names itself as canonical and in its share card", () => {
    for (const [path, m] of entries) {
      expect(m.alternates?.canonical, path).toBe(path);
      expect(m.openGraph?.url, path).toBe(path);
      expect(m.openGraph?.siteName, path).toBe("Vending Connector");
    }
  });

  it("titles and descriptions are unique, sized for results, and leave the brand to the template", () => {
    const titles = entries.map(([, m]) => String(m.title));
    const descriptions = entries.map(([, m]) => String(m.description));
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(descriptions).size).toBe(descriptions.length);
    for (const t of titles) expect(t, t).not.toMatch(/Vending Connector$/);
    for (const d of descriptions) {
      expect(d.length, d).toBeGreaterThanOrEqual(50);
      expect(d.length, d).toBeLessThanOrEqual(170);
    }
  });

  it("every registered page uses its entry", () => {
    for (const [path] of entries) {
      const src = routeFiles(path).map(read).join("\n");
      expect(src, path).toContain(`PUBLIC_PAGE_METADATA["${path}"]`);
    }
  });

  it("states no prices or statistics", () => {
    for (const [path, m] of entries) expect(`${m.title} ${m.description}`, path).not.toMatch(/\$\d|\d+%|\d{2,}\+/);
  });
});

describe("private pages", () => {
  it("are noindex with no canonical", () => {
    const m = privatePageMetadata("Checkout");
    expect(m.robots).toEqual({ index: false, follow: false });
    expect(m.alternates).toBeNull();
  });

  it("covers account, checkout and onboarding screens", () => {
    const routes = [
      "/forgot-password", "/reset-password", "/check-email", "/resend-verification", "/verify-email", "/verify-email-required",
      "/coffee/guest-checkout", "/placement/onboarding", "/financing/complete-application",
      "/smart-coolers/[id]/checkout", "/locators/[id]/checkout",
    ];
    for (const r of routes) expect(routeFiles(r).map(read).join("\n"), r).toContain("privatePageMetadata(");
  });
});

describe("inherited metadata", () => {
  it("the root layout sets no canonical or share URL for every page to inherit", () => {
    const layout = read("layout.tsx");
    expect(layout).not.toMatch(/canonical/);
    expect(layout).not.toMatch(/url: "https:\/\/vendingconnector\.com"/);
    expect(read("page.tsx")).toMatch(/canonical: "\/"/);
  });

  it("no page repeats the brand that the title template already adds", () => {
    const offenders = walk(APP).flatMap(brandedTitles);
    expect(offenders).toEqual([]);
  });

  it("publicPageMetadata adds the brand only to the share title", () => {
    const m = publicPageMetadata("/x", "Example Page", "An example description that is long enough to be realistic here.");
    expect(m.title).toBe("Example Page");
    expect(m.openGraph?.title).toBe("Example Page | Vending Connector");
  });
});
