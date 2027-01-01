import { test, expect, signIn } from "../support";
import type { APIRequestContext } from "@playwright/test";

// Sprint 3 search metadata, read from the rendered HTML: each public page
// has its own title, canonical and share URL; account and checkout screens
// are noindex; the sitemap lists only public pages. Synthetic data only.

async function head(request: APIRequestContext, path: string) {
  const res = await request.get(path, { maxRedirects: 0 });
  expect(res.status(), path).toBe(200);
  const html = await res.text();
  const one = (re: RegExp) => html.match(re)?.[1] ?? null;
  return {
    title: one(/<title>([^<]*)<\/title>/),
    canonical: one(/<link rel="canonical" href="([^"]*)"/),
    ogUrl: one(/<meta property="og:url" content="([^"]*)"/),
    robots: one(/<meta name="robots" content="([^"]*)"/),
    description: one(/<meta name="description" content="([^"]*)"/),
  };
}

const PUBLIC_PAGES: Array<[string, string]> = [
  ["/", "Vending Connector | Equipment, Financing, Locations &amp; Coffee for Vending"],
  ["/how-it-works", "How It Works | Vending Connector"],
  // S4-01B: the financing application and location request form need an
  // account (noindex, below); their public service pages stay indexable.
  ["/services/financing", "Equipment Financing | Vending Connector"],
  ["/vending-trader", "Buy &amp; Sell Used Vending Machines | Vending Trader"],
  ["/smart-coolers", "Smart Coolers &amp; AI Vending Machines | Vending Connector"],
  ["/locators", "Hire a Vending Locator | Vending Connector"],
  ["/services/location-services", "Location Acquisition | Vending Connector"],
  ["/careers", "Careers | Vending Connector"],
  ["/services/coffee", "Commercial Coffee Programs | Vending Connector"],
];

test("public pages carry their own title, canonical and share URL", async ({ request }) => {
  const titles = new Set<string>();
  for (const [path, title] of PUBLIC_PAGES) {
    const m = await head(request, path);
    expect(m.title, path).toBe(title);
    expect(m.title, `${path} repeats the brand`).not.toMatch(/Vending Connector.*\| Vending Connector$/);
    expect(new URL(m.canonical ?? "http://x/none").pathname, `${path} canonical`).toBe(path);
    expect(new URL(m.ogUrl ?? "http://x/none").pathname, `${path} og:url`).toBe(path);
    expect(m.description, path).toBeTruthy();
    expect(m.robots, path).toBeNull();
    titles.add(m.title ?? "");
  }
  expect(titles.size, "titles are unique").toBe(PUBLIC_PAGES.length);
});

test("account and onboarding screens are noindex and claim no canonical", async ({ request }) => {
  for (const path of ["/forgot-password", "/check-email", "/verify-email-required", "/placement/onboarding", "/coffee/guest-checkout"]) {
    const m = await head(request, path);
    expect(m.robots, path).toBe("noindex, nofollow");
    expect(m.canonical, `${path} must not point at the homepage`).toBeNull();
  }
});

test("the sitemap lists public pages only", async ({ request }) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  const paths = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  for (const p of ["/", "/vending-trader", "/services/financing", "/services/location-services", "/smart-coolers", "/locators", "/how-it-works", "/services/coffee"]) expect(paths).toContain(p);
  for (const p of ["/login", "/signup", "/browse-requests", "/browse-operators", "/routes-for-sale", "/pricing", "/dashboard", "/financing", "/request-location"]) expect(paths).not.toContain(p);
  for (const p of paths) {
    const res = await request.get(p, { maxRedirects: 0 });
    expect(res.status(), `${p} opens without signing in`).toBe(200);
  }
});

test("the account-only financing and location request forms are noindex (S4-01B)", async ({ page, request }) => {
  for (const path of ["/financing", "/request-location"]) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), `${path} sends guests to sign up`).toBe(307);
    expect(res.headers().location, path).toMatch(/\/signup\?/);
  }
  await signIn(page, "operator", "/financing");
  await expect(page).toHaveURL(/\/financing$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  await page.goto("/request-location");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
});
