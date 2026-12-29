import { test, expect, signIn } from "../support";
import type { Locator, Page } from "@playwright/test";

// Sprint 3 mobile pass: logo, touch targets, horizontal overflow, the
// floating financing button and hero video loading on phone, tablet and
// desktop widths. Public pages, plus one header check signed in as a synthetic
// persona.

const DEVICES = {
  "small phone": { width: 320, height: 640 },
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  desktop: { width: 1440, height: 900 },
} as const;

// S4-01B: /financing and /request-location need an account; their public
// service pages take their place here, and the signup wizard is covered
// at every width by 18-onboarding.
const PUBLIC_PAGES = ["/", "/how-it-works", "/smart-coolers", "/services/financing", "/services/location-services", "/locators", "/services/coffee", "/signup", "/login"];

async function box(l: Locator) {
  const b = await l.boundingBox();
  expect(b, "element is laid out").not.toBeNull();
  return b!;
}

/** Both words are rendered inside the home link's box. */
async function expectWordmark(logo: Locator) {
  const outer = await box(logo);
  for (const word of ["Vending", "Connector"]) {
    const line = logo.getByText(word, { exact: true });
    await expect(line).toBeVisible();
    const b = await box(line);
    expect(b.x, `${word} left edge`).toBeGreaterThanOrEqual(outer.x - 0.5);
    expect(b.y, `${word} top edge`).toBeGreaterThanOrEqual(outer.y - 0.5);
    expect(b.x + b.width, `${word} right edge`).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
    expect(b.y + b.height, `${word} bottom edge`).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
  }
  await expect(logo.getByText("Connector", { exact: true })).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
}

/** Neither old logo PNG, directly or through the image optimizer's URL. */
async function expectNoOldLogo(region: Locator) {
  await expect(region.first()).toBeAttached();
  for (const html of await region.evaluateAll((nodes) => nodes.map((n) => n.outerHTML))) {
    expect(html).not.toMatch(/logo-vc(-wordmark)?\.png/);
  }
}

/** Keyboard focus landed here and draws an outline a person can see. */
async function expectVisibleFocus(link: Locator) {
  await expect(link).toBeFocused();
  await expect(link).toHaveCSS("outline-style", "solid");
  await expect(link).toHaveCSS("outline-width", "2px");
  await expect(link).not.toHaveCSS("outline-color", "rgba(0, 0, 0, 0)");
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
      await expect(logo).toHaveAccessibleName("Vending Connector home");
      await expectWordmark(logo);
      await expectNoOldLogo(page.locator("header").filter({ has: logo }));
      await expectNoOldLogo(page.locator("footer"));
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
        await menu.click();
        const drawer = page.getByTestId("mobile-nav");
        await expect(drawer).toBeVisible();
        await expectNoOldLogo(drawer);
      }
    });
  });
}

test.describe("keyboard", () => {
  test("the header and footer home links take focus and show it", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/how-it-works");
    const logo = page.getByTestId("navbar-logo");
    await expect(logo).toBeVisible();
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("Tab");
      if (await logo.evaluate((el) => el === document.activeElement)) break;
    }
    await expectVisibleFocus(logo);

    // Step back into the footer's home link from the phone link that follows it.
    const footer = page.locator("footer");
    await footer.locator('a[href^="tel:"]').focus();
    await page.keyboard.press("Shift+Tab");
    await expectVisibleFocus(footer.getByRole("link", { name: "Vending Connector home" }));
  });
});

test.describe("signed in on a small phone", () => {
  test.use({ viewport: DEVICES["small phone"] });

  test("the wordmark, mode switch and menu button do not overlap", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "operator");
    await page.goto("/how-it-works");
    const header = page.locator("header").filter({ has: page.getByTestId("navbar-logo") });
    const switchSlot = header.locator('[data-testid="mode-switch"], [data-testid="mode-switch-placeholder"]');
    await expect(switchSlot).toHaveCount(1);
    const logo = header.getByTestId("navbar-logo");
    await expectWordmark(logo);
    const l = await box(logo);
    const s = await box(switchSlot);
    const m = await box(header.getByRole("button", { name: "Open menu" }));
    expect(s.x, "mode switch clears the wordmark").toBeGreaterThanOrEqual(l.x + l.width);
    expect(s.x + s.width, "mode switch clears the menu button").toBeLessThanOrEqual(m.x);
    expect(m.x + m.width).toBeLessThanOrEqual(DEVICES["small phone"].width);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });
});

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

    // S4-01B: the request form is account-only now, so the typing check runs signed in.
    await signIn(page, "operator", "/request-location");
    await expect(page).toHaveURL(/\/request-location$/);
    await expect(fab).toHaveAttribute("data-visible", "true");
    await page.locator("main input:visible").first().focus();
    await expect(fab).toHaveAttribute("data-visible", "false");
    await page.locator("main input:visible").first().blur();
    await expect(fab).toHaveAttribute("data-visible", "true");
  });

  test("phones load the small hero video", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/");
    // The video mounts when its frame scrolls into view. S4-01D's quick-path
    // bar starts the frame lower on phones, so scroll the frame (always
    // present) rather than the not-yet-mounted video.
    await page.getByTestId("home-hero-video").scrollIntoViewIfNeeded();
    const video = page.getByTestId("home-hero-video").locator("video");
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
