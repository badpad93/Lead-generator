import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

/** Service pages: signed-out visitors get sign-up and sign-in; signed-in customers get the service itself. */
vi.mock("@/lib/supabase", () => ({ createBrowserClient: () => ({ auth: { getSession: async () => ({ data: { session: null } }) } }) }));

import ServiceHeroActions, { GuestActions, MemberAction } from "./ServiceHeroActions";

const LINKS = { slug: "financing", next: "/financing", memberCta: "Start your financing application", signupHref: "/signup?intent=financing&next=%2Ffinancing" };

describe("ServiceHeroActions", () => {
  it("first paint (and search engines) shows the signed-out buttons", () => {
    const html = renderToStaticMarkup(createElement(ServiceHeroActions, LINKS));
    expect(html).toContain('data-signed-in="false"');
    expect(html).toContain('data-testid="service-signup"');
    expect(html).toContain('href="/signup?intent=financing&amp;next=%2Ffinancing"');
    expect(html).toContain('href="/login?redirect=%2Ffinancing"');
    expect(html).not.toContain("service-continue");
  });

  it("a signed-in customer gets one button straight to the service", () => {
    const html = renderToStaticMarkup(createElement(MemberAction, LINKS));
    expect(html).toContain('data-testid="service-continue"');
    expect(html).toContain('href="/financing"');
    expect(html).toContain("Start your financing application");
    expect(html).not.toMatch(/Create Your Free Account|Sign in/);
  });

  it("the signed-out buttons keep the destination for after sign-in", () => {
    const html = renderToStaticMarkup(createElement(GuestActions, { slug: "coffee", next: "/coffee", signupHref: "/signup?intent=coffee" }));
    expect(html).toContain("Create Your Free Account");
    expect(html).toContain('href="/login?redirect=%2Fcoffee"');
  });
});
