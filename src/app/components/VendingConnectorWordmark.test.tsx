import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import VendingConnectorWordmark, { type WordmarkVariant } from "./VendingConnectorWordmark";

const render = (variant?: WordmarkVariant) => renderToStaticMarkup(createElement(VendingConnectorWordmark, { variant }));

describe("VendingConnectorWordmark", () => {
  it("stacks bold navy Vending over unbacked green Connector by default", () => {
    const html = render();
    expect(html).toMatch(/flex-col[^"]*font-sans font-bold/);
    expect(html).toMatch(/<span class="[^"]*text-navy[^"]*">Vending<\/span><span class="px-1 text-vinnie-green">Connector<\/span>/);
    expect(html).not.toMatch(/bg-navy|rounded-sm/);
    expect(render("stacked")).toBe(html);
  });

  it("renders the compact mark as a plain navy capital V", () => {
    expect(render("compact")).toMatch(/^<span class="[^"]*text-navy[^"]*">V<\/span>$/);
  });

  it("uses a light Vending line and unbacked green Connector on dark backgrounds", () => {
    const html = render("dark");
    expect(html).toMatch(/<span class="[^"]*text-white[^"]*">Vending<\/span><span class="[^"]*text-vinnie-green[^"]*">Connector<\/span>/);
    expect(html).not.toContain("bg-navy");
  });

  it("is text only: no image, vector or embedded data", () => {
    for (const variant of ["stacked", "compact", "dark"] as const) {
      expect(render(variant)).not.toMatch(/<img|<svg|data:|url\(/);
    }
  });
});
