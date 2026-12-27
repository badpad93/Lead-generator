import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Anonymous visitor: the auth gate sees no session. Brands are synthetic.
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: null }, error: null }),
      getSession: async () => ({ data: { session: null } }),
    },
  }),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }),
}));
vi.mock("@/lib/vendingBrands", () => ({ getPublicBrands: async () => [{ slug: "synthetic-brand" }, { slug: "" }] }));

process.env.NEXT_PUBLIC_SUPABASE_URL ||= "https://example.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= "anon-placeholder";
process.env.SUPABASE_SERVICE_ROLE_KEY ||= "service-placeholder";

import sitemap from "./sitemap";
import { proxy } from "@/proxy";
import { isTokenPage } from "@/lib/tokenPages";
import { PUBLIC_PAGE_METADATA } from "@/lib/seo/pageMetadata";
import { SERVICES } from "@/lib/experience/services";

const HOST = "vendingconnector.com";
const paths = async () => (await sitemap()).map((e) => new URL(e.url).pathname);

describe("sitemap", () => {
  it("lists only pages a signed-out visitor can open", async () => {
    for (const path of await paths()) {
      const res = await proxy(new NextRequest(`https://${HOST}${path}`, { headers: { host: HOST } }));
      expect(res.headers.get("location"), `${path} redirects a signed-out visitor`).toBeNull();
      expect(isTokenPage(path), path).toBe(false);
    }
  });

  it("leaves out sign-in screens, checkout and pages behind sign-in", async () => {
    const listed = await paths();
    for (const p of ["/login", "/signup", "/browse-requests", "/browse-operators", "/routes-for-sale", "/pricing"]) expect(listed).not.toContain(p);
    expect(listed.filter((p) => /checkout|onboarding|verify|password/.test(p))).toEqual([]);
    expect(new Set(listed).size, "no duplicates").toBe(listed.length);
  });

  it("includes every public marketing page, service and brand", async () => {
    const listed = await paths();
    for (const p of Object.keys(PUBLIC_PAGE_METADATA)) expect(listed, p).toContain(p);
    for (const s of SERVICES) expect(listed).toContain(`/services/${s.slug}`);
    expect(listed).toContain("/brands/synthetic-brand");
    expect(listed).not.toContain("/brands/");
  });
});

describe("footer links", () => {
  it("are unique and mostly public pages that the sitemap lists", async () => {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { default: Footer } = await import("@/app/components/Footer");
    const html = renderToStaticMarkup(createElement(Footer));
    const hrefs = [...html.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1]).filter((h) => h !== "/");
    expect(new Set(hrefs).size, "no duplicate links").toBe(hrefs.length);
    const listed = new Set(await paths());
    const publicLinks = hrefs.filter((h) => listed.has(h));
    expect(publicLinks.length).toBeGreaterThanOrEqual(12);
    for (const h of hrefs.filter((x) => !listed.has(x))) expect(["/machines-for-sale", "/browse-requests", "/routes-for-sale", "/browse-operators"], h).toContain(h);
  });
});
