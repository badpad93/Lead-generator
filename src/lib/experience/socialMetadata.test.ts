import { describe, expect, it } from "vitest";
import { serviceMetadata, socialMetadata, SITE_OG_IMAGE } from "./socialMetadata";
import { SERVICES } from "./services";

describe("link-preview metadata", () => {
  it("service pages name the brand once in the tab title (the layout template adds it)", () => {
    for (const s of SERVICES) {
      const m = serviceMetadata(s);
      expect(m.title).toBe(s.title);
      expect(String(m.title)).not.toContain("Vending Connector");
    }
  });

  it("service pages get their own preview text, URL and the site image", () => {
    const coffee = SERVICES.find((s) => s.slug === "coffee")!;
    const m = serviceMetadata(coffee);
    expect(m.alternates?.canonical).toBe("/services/coffee");
    expect(m.openGraph).toMatchObject({ title: `${coffee.title} | Vending Connector`, description: coffee.summary, url: "/services/coffee", siteName: "Vending Connector" });
    expect(m.openGraph?.images).toEqual([SITE_OG_IMAGE]);
    expect(m.twitter).toMatchObject({ card: "summary_large_image", title: `${coffee.title} | Vending Connector`, description: coffee.summary });
  });

  it("any page that customises its preview keeps the site image", () => {
    const m = socialMetadata({ title: "T", description: "D", path: "/" });
    expect(m.openGraph?.images).toEqual([SITE_OG_IMAGE]);
    expect((m.twitter as { images?: unknown }).images).toEqual([SITE_OG_IMAGE.url]);
  });
});
