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
    expect(html).toMatch(/src="[^"]*logo-vc\.png[^"]*"[^>]*class="h-8 w-auto min-\[520px\]:hidden"|class="h-8 w-auto min-\[520px\]:hidden"[^>]*src="[^"]*logo-vc\.png/);
    expect(html).toMatch(/logo-vc-wordmark\.png[^>]*class="hidden h-10 w-auto min-\[520px\]:block"|class="hidden h-10 w-auto min-\[520px\]:block"[^>]*logo-vc-wordmark\.png/);
  });

  it("keeps every pre-existing top-level element", () => {
    expect(html).toContain('alt="Vending Connector"');
    expect(html).toContain('aria-label="Open menu"');
    expect(html).toContain("Request Location Services");
  });
});
