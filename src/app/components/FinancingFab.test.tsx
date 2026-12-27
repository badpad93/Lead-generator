import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

/** The floating financing button never overlays the full-screen Vinnie app. */
const nav = { pathname: "/" };
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

import FinancingFab from "./FinancingFab";

describe("FinancingFab", () => {
  it("renders on public marketplace routes, visible and reachable on first paint", () => {
    for (const p of ["/smart-coolers", "/explore", "/machines-for-sale"]) {
      nav.pathname = p;
      const html = renderToStaticMarkup(createElement(FinancingFab));
      expect(html, p).toContain('aria-label="Get Financing"');
      expect(html, p).toContain('data-visible="true"');
      expect(html.slice(0, html.indexOf(">")), p).not.toMatch(/aria-hidden|tabindex/);
    }
  });

  it("renders nothing on /assistant and below, and on its existing exclusions", () => {
    for (const p of ["/assistant", "/assistant/anything", "/financing", "/sales", "/admin/x", "/coffee"]) {
      nav.pathname = p;
      expect(renderToStaticMarkup(createElement(FinancingFab)), p).toBe("");
    }
  });
});
