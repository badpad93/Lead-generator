import { test, expect } from "../support";
import type { Locator, Page } from "@playwright/test";

// Sprint 3 mobile pass: logo, touch targets, horizontal overflow, the
// floating financing button and hero video loading on phone, tablet and
// desktop widths. Public pages only; no accounts or data involved.

const DEVICES = {
  "small phone": { width: 320, height: 640 },
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  desktop: { width: 1440, height: 900 },
} as const;

const PUBLIC_PAGES = ["/", "/how-it-works", "/smart-coolers", "/financing", "/request-location", "/locators", "/services/coffee", "/signup", "/login"];

async function box(l: Locator) {
  const b = await l.boundingBox();
  expect(b, "element is laid out").not.toBeNull();
  return b!;
}

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

for (const [name, viewport] of Object.entries(DEVICES)) {
  test.describe(name, () => {
    test.use({ viewport });

    test(`public pages fit the screen and the logo shows the name (${viewport.width}px)`, async ({ page, blockedRequests: _blocked }) => {
      for (const path of PUBLIC_PAGES) {
        await page.goto(path);
        await expect(page.locator("main").first()).toBeVisible();
        expect(await horizontalOverflow(page), `${path} scrolls sideways`).toBeLessThanOrEqual(0);
      }
      await page.goto("/");
      const logo = page.getByTestId("navbar-logo");
      await expect(logo.locator("img")).toHaveAttribute("alt", "Vending Connector");
      await expect(logo.locator("img")).toHaveAttribute("src", /logo-vc-wordmark/);
      const logoBox = await box(logo);
      expect(logoBox.width, "wordmark, not the bare mark").toBeGreaterThan(60);
      if (viewport.width < 1280) {
        const menu = page.getByRole("button", { name: "Open menu" });
        const menuBox = await box(menu);
        expect(logoBox.x + logoBox.width, "logo clears the menu button").toBeLessThan(menuBox.x);
        expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(viewport.width);
        const switchSlot = page.locator('[data-testid="mode-switch"], [data-testid="mode-switch-placeholder"]').first();
        if (await switchSlot.count()) {
          const s = await box(switchSlot);
          expect(s.x, "mode switch clears the logo").toBeGreaterThanOrEqual(logoBox.x + logoBox.width);
          expect(s.x + s.width, "mode switch clears the menu button").toBeLessThanOrEqual(menuBox.x);
        }
      }
    });
  });
}

test.describe("phone", () => {
  test.use({ viewport: DEVICES.phone, hasTouch: true });

  test("menu controls are comfortable touch targets", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/how-it-works");
    const open = page.getByRole("button", { name: "Open menu" });
    const o = await box(open);
    expect(Math.min(o.width, o.height)).toBeGreaterThanOrEqual(44);
    await open.tap();
    const drawer = page.getByTestId("mobile-nav");
    await expect(drawer).toBeVisible();
    const c = await box(drawer.getByRole("button", { name: "Close menu" }));
    expect(Math.min(c.width, c.height)).toBeGreaterThanOrEqual(44);
    const links = drawer.getByRole("link");
    const count = await links.count();
    expect(count).toBeGreaterThan(3);
    for (let i = 0; i < count; i++) {
      const l = links.nth(i);
      if (!(await l.isVisible())) continue;
      expect((await box(l)).height, `${await l.textContent()}`).toBeGreaterThanOrEqual(40);
    }
  });

  test("the financing button steps aside while scrolling down or typing", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/smart-coolers");
    const fab = page.getByTestId("financing-fab");
    await expect(fab).toHaveAttribute("data-visible", "true");
    const f = await box(fab);
    expect(Math.min(f.width, f.height)).toBeGreaterThanOrEqual(44);
    expect(f.x + f.width).toBeLessThanOrEqual(DEVICES.phone.width);

    await page.mouse.wheel(0, 600);
    await expect(fab).toHaveAttribute("data-visible", "false");
    await expect(fab).toHaveAttribute("aria-hidden", "true");
    await page.mouse.wheel(0, -200);
    await expect(fab).toHaveAttribute("data-visible", "true");

    await page.goto("/request-location");
    await expect(fab).toHaveAttribute("data-visible", "true");
    await page.locator("main input:visible").first().focus();
    await expect(fab).toHaveAttribute("data-visible", "false");
    await page.locator("main input:visible").first().blur();
    await expect(fab).toHaveAttribute("data-visible", "true");
  });

  test("phones load the small hero video", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/");
    const video = page.getByTestId("home-hero-video").locator("video");
    await video.scrollIntoViewIfNeeded();
    await expect(video).toHaveAttribute("data-variant", "mobile");
    await expect(video.locator("source").first()).toHaveAttribute("src", /-mobile\.webm$/);
  });
});

test.describe("reduced motion", () => {
  test.use({ viewport: DEVICES.desktop, reducedMotion: "reduce" });

  test("downloads no video and keeps the poster", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/");
    const media = page.getByTestId("home-hero-video");
    await expect(media.locator("img")).toBeVisible();
    await page.waitForTimeout(500);
    await expect(media.locator("video")).toHaveCount(0);
  });
});
