import { test, expect, signIn } from "../support";
import type { Locator } from "@playwright/test";
import { MARKETPLACE_IDS, SENTINELS } from "../fixtures/personas.mjs";

// Sprint 3: public marketplace previews on the homepage and /explore.
// The synthetic listings carry SENTINEL values in every restricted field;
// none of them may reach a signed-out visitor, in the HTML or the RSC payload.

const RESTRICTED = Object.values(SENTINELS).flatMap((v) =>
  typeof v === "number" ? [String(v), v.toLocaleString("en-US"), (v / 100).toFixed(2)] : [v],
);

const EQUIPMENT_TITLE = "AI Coolers, Machines, and Other Products";

function expectNoRestricted(body: string, where: string) {
  for (const value of RESTRICTED) expect(body, `${where} leaks ${value}`).not.toContain(value);
}

/** A combined equipment entry and its title stay on screen, unclipped. */
async function expectEquipmentFits(entry: Locator, width: number) {
  const title = entry.getByText(EQUIPMENT_TITLE, { exact: true });
  await expect(title).toBeVisible();
  for (const part of [entry, title]) {
    const box = (await part.boundingBox())!;
    expect(box.x, `equipment entry starts on screen at ${width}px`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `equipment entry fits at ${width}px`).toBeLessThanOrEqual(width);
    // Inline elements report a client size of 0, so only boxes are measured.
    const clipped = await part.evaluate(
      (el) => el.clientWidth > 0 && (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight),
    );
    expect(clipped, `equipment entry is not clipped at ${width}px`).toBe(false);
  }
}

test("homepage service rows show one equipment entry and keep the other destinations", async ({ page, blockedRequests: _blocked }) => {
  await page.goto("/");
  const services = page.locator("section#explore");
  const row = services.getByRole("link", { name: EQUIPMENT_TITLE });
  await expect(row).toHaveCount(1);
  await expect(row.getByText(EQUIPMENT_TITLE, { exact: true })).toBeVisible();
  await expect(row).toHaveAttribute("href", "/smart-coolers");
  for (const slug of ["ai-vending", "equipment"]) await expect(services.locator(`a[href="/services/${slug}"]`)).toHaveCount(0);

  // Exact order: the combined row first, then every other service as before.
  const hrefs = await services.locator("li a").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  const others = ["financing", "location-services", "location-marketplace", "coffee", "workplace-coffee", "business-vending", "locators", "suppliers"];
  expect(hrefs).toEqual(["/smart-coolers", ...others.map((slug) => `/services/${slug}`)]);
  for (const [id, href] of [["operators", "/get-locations"], ["businesses", "/get-vending"], ["partners", "/become-a-locator"]]) {
    await expect(services.getByTestId(`home-hub-${id}`)).toHaveAttribute("href", href);
  }
});

test("homepage previews the live marketplaces without restricted details", async ({ page, request, blockedRequests: _blocked }) => {
  await page.goto("/");
  await expect(page.getByTestId("home-offer"), "the 10/10/10 offer still leads").toBeVisible();
  await expect(page.getByTestId("home-hero-video")).toBeVisible();

  const section = page.getByTestId("home-marketplace");
  await expect(section.getByRole("heading", { name: "Explore the Vending Marketplace" })).toBeVisible();
  const locations = section.getByTestId("home-marketplace-locations");
  await expect(locations).toContainText("3 open requests"); // the non-public request is not counted
  await expect(locations.getByTestId("home-location-preview")).toHaveCount(3);
  await expect(locations).toContainText("Office / Corporate location");
  const equipment = section.getByTestId("home-marketplace-equipment");
  await expect(section.getByRole("link", { name: EQUIPMENT_TITLE })).toHaveCount(1);
  await expect(equipment.getByRole("heading", { name: EQUIPMENT_TITLE, exact: true })).toBeVisible();
  await expect(equipment).toHaveAttribute("href", "/smart-coolers");
  await expect(equipment).not.toContainText(/\d+ (models?|machines? listed)/);
  for (const title of ["AI Smart Coolers", "Vending Machines"]) {
    await expect(section.getByRole("heading", { name: title, exact: true })).toHaveCount(0);
  }
  await expect(section.locator('a[href="/smart-coolers"]')).toHaveCount(1);
  await expect(section.locator('a[href="/machines-for-sale"]')).toHaveCount(0);
  const artwork = equipment.locator("img");
  await expect(artwork).toHaveAttribute("src", "/images/marketing/marketplace-vending.svg");
  await expect(artwork).toHaveAttribute("alt", "");
  await artwork.scrollIntoViewIfNeeded(); // the image is lazy-loaded
  await expect
    .poll(() => artwork.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), { message: "equipment artwork loads" })
    .toBe(true);
  await expect(section.getByTestId("home-marketplace-routes")).toContainText("1 route for sale");
  await expect(section.getByTestId("home-marketplace-locators")).toContainText("1 open contract");
  await expect(section.getByTestId("home-marketplace-coffee")).toHaveAttribute("href", "/services/coffee");
  await expect(section.getByTestId("home-marketplace-routes")).toHaveAttribute("href", "/routes-for-sale");
  await expect(section.getByTestId("home-marketplace-locators")).toHaveAttribute("href", "/services/locators");
  await expect(locations.getByRole("link", { name: "Find Opportunities" })).toHaveAttribute("href", "/browse-requests");
  for (const row of await locations.getByTestId("home-location-preview").all()) {
    await expect(row).toHaveAttribute("href", /^\/requests\/[0-9a-f-]+$/);
  }

  expectNoRestricted(await page.content(), "homepage DOM");
  expectNoRestricted(await (await request.get("/")).text(), "homepage response");
});

test("a guest follows the combined equipment tile to smart coolers", async ({ page, blockedRequests: _blocked }) => {
  await page.goto("/");
  await page.getByTestId("home-marketplace-equipment").click();
  await expect(page).toHaveURL(/\/smart-coolers$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("explore shows every category, and listings stay behind sign-in", async ({ page, request, blockedRequests: _blocked }) => {
  const res = await request.get("/explore");
  expect(res.status()).toBe(200);
  expectNoRestricted(await res.text(), "/explore response");

  await page.goto("/explore");
  await expect(page).toHaveTitle("Explore the Vending Marketplace | Vending Connector");
  for (const id of ["locations", "smart-coolers", "machines", "routes", "coffee", "locators"]) {
    await expect(page.getByTestId(`explore-${id}`)).toBeVisible();
  }
  await expect(page.getByTestId("preview-location")).toHaveCount(3);
  await expect(page.getByTestId("preview-machine")).toContainText("Synthetic Combo 5000");
  await expect(page.getByTestId("preview-machine")).toContainText("Austin, TX");
  await expect(page.getByTestId("preview-route")).toContainText("12-machine route");
  await expect(page.getByTestId("preview-route")).toContainText("Location contracts");
  await expect(page.getByTestId("preview-locator")).toContainText("3 locations wanted");
  await expect(page.getByTestId("preview-smart-cooler").first()).toBeVisible();
  await expect(page.getByTestId("access-account")).toContainText("Full listing details and prices");
  await expect(page.getByTestId("explore-suppliers").getByRole("link", { name: /supplier opportunities/i })).toHaveAttribute("href", "/services/suppliers");
  expectNoRestricted(await page.content(), "/explore DOM");

  // A signed-out visitor who picks a listing is asked to sign in, and the
  // listing they chose is kept as the destination.
  await page.getByTestId("preview-machine").click();
  // (the login bounce, or the contextual /join prompt once that ships).
  await expect(page).toHaveURL(new RegExp(`(redirect|next)=%2Fmachines-for-sale%2F${MARKETPLACE_IDS.machine}`));

});

test("signed-in operators go straight from a preview to the listing", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "operator");
  await page.goto("/explore");
  await expect(page.getByRole("link", { name: "Create Your Free Account" })).toHaveCount(0);
  await page.getByTestId("preview-location").first().click();
  await expect(page).toHaveURL(/\/requests\/80000000-0000-4000-8000-00000000000\d$/);
});

test("marketplace previews fit small phones without sideways scrolling", async ({ page, blockedRequests: _blocked }) => {
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const rows = page.getByTestId("home-location-preview");
    await expect(rows).toHaveCount(3);
    for (const box of await Promise.all((await rows.all()).map((r) => r.boundingBox()))) {
      expect((box?.x ?? 0) + (box?.width ?? 0), `location row fits at ${width}px`).toBeLessThanOrEqual(width);
    }
    await expectEquipmentFits(page.getByTestId("home-marketplace-equipment"), width);
    await expectEquipmentFits(page.locator("section#explore").getByRole("link", { name: EQUIPMENT_TITLE }), width);
    expect(await overflow(), `/ at ${width}px`).toBeLessThanOrEqual(0);
    await page.goto("/explore");
    await expect(page.locator("main").first()).toBeVisible();
    expect(await overflow(), `/explore at ${width}px`).toBeLessThanOrEqual(0);
  }
});
