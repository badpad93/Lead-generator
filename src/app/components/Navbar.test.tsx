import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * Static first paint of the global Navbar (effects do not run): the mode
 * switch is present outside /assistant, offers Dashboard immediately,
 * sends the not-yet-known viewer through login, and reserves the Vinnie
 * slot without linking to /assistant until the status endpoint answers.
 */
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: () => undefined }) }));
vi.mock("@/lib/supabase", () => ({ createBrowserClient: () => { throw new Error("effects must not run in a static render"); } }));

import Navbar from "./Navbar";

describe("Navbar mode switch", () => {
  const html = renderToStaticMarkup(createElement(Navbar));

  it("reserves the switch's place in the bar between the wordmark and the mobile hamburger", () => {
    const at = html.indexOf('data-testid="mode-switch-placeholder"');
    expect(at).toBeGreaterThan(html.indexOf("Vending Connector"));
    expect(at).toBeLessThan(html.indexOf('aria-label="Open menu"'));
  });

  it("shows no selector on first paint (flag unknown): no AI Mode link, only the invisible spacer", () => {
    expect(html).not.toContain('data-testid="mode-switch"');
    expect(html).not.toContain('href="/login?redirect=/dashboard"');
    expect(html).not.toContain('href="/assistant"');
    expect(html).toContain('data-testid="mode-switch-placeholder"');
    // AI Mode is not offered while the flag is unknown or off.
    expect(html).not.toMatch(/<a [^>]*>AI Mode<\/a>/);
  });

  it("swaps the wordmark for the compact mark below 520px so mark, switch, and menu button always fit", () => {
    // Legacy header (NEXT_PUBLIC_EXPERIENCE_V2=off); the live header is PrimaryNav.
    expect(html).toMatch(/<span class="min-\[520px\]:hidden"><span class="[^"]*">V<\/span><\/span>/);
    expect(html).toMatch(/<span class="hidden min-\[520px\]:block"><span class="[^"]*"><span class="[^"]*">Vending<\/span><span class="[^"]*">Connector<\/span>/);
  });

  it("names the home link and references neither old logo image", () => {
    expect(html).toMatch(/<a [^>]*aria-label="Vending Connector home"[^>]*href="\/"/);
    expect(html).not.toMatch(/logo-vc(-wordmark)?\.png/);
  });

  it("keeps the brand link keyboard-focusable with a visible focus outline", () => {
    const brand = html.match(/<a [^>]*aria-label="Vending Connector home"[^>]*>/)?.[0] ?? "";
    expect(brand).toContain('href="/"');
    expect(brand).not.toContain("tabindex");
    for (const cls of ["focus-visible:outline-2", "focus-visible:outline-offset-2", "focus-visible:outline-navy"]) expect(brand).toContain(cls);
  });

  it("marks the drawer's V as decorative beside the visible brand name", () => {
    expect(html).toMatch(/<span aria-hidden="true" class="[^"]*rounded-full bg-white[^"]*"><span class="[^"]*">V<\/span><\/span><span class="[^"]*">Vending Connector<\/span>/);
  });

  it("keeps every pre-existing top-level element", () => {
    expect(html).toContain('aria-label="Vending Connector home"');
    expect(html).toContain('aria-label="Open menu"');
    expect(html).toContain("Request Location Services");
  });
});
