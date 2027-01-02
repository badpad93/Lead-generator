import { spawn, type ChildProcess } from "node:child_process";
import type { Page } from "@playwright/test";
import { e2eEnv } from "../../playwright.config";
import { test, expect, MOCK } from "../support";

// The default server has the guided switch unset; one started here enables it. Checkout POSTs never reach either.

const MACHINE = "70000000-0000-4000-8000-000000000015";
const PATH = `/smart-coolers/${MACHINE}/checkout`;
const ENABLED = "http://127.0.0.1:3101";
const ACKS = [
  "I agree to source coffee, pods, and supplies exclusively through the marketplace while the brewer is on loan.",
  "I understand the $500 per brewer per month minimum purchase requirement.",
  "I understand I'm responsible for shipping, installation, maintenance, and return of the loaned brewer.",
];
const CONTACT = { full_name: "Test Buyer", email: "buyer@example.test", phone: "" };
const DELIVERY = { delivery_address: "1 Synthetic Way", delivery_city: "Austin", delivery_state: "TX", delivery_zip: "78701" };
const COFFEE_ADDRESS = { delivery_address: "2 Sample Road", delivery_city: "Dallas", delivery_state: "TX", delivery_zip: "75201" };
const MACHINE_ONLY = { ...CONTACT, ...DELIVERY, white_glove: true, haul_away: true, coffee_requested: false };
const WITH_COFFEE = {
  ...MACHINE_ONLY, coffee_requested: true,
  coffee: {
    business_name: "", num_locations: "", estimated_volume: "", notes: "",
    contact_name: CONTACT.full_name, email: CONTACT.email, phone: "",
    ...COFFEE_ADDRESS, items: [{ product_id: "synthetic-beans", quantity: 1 }], fol_signature: "Synthetic Signer",
    acks: { coffee_ack_exclusive_supply: true, coffee_ack_minimum_purchase: true, coffee_ack_shipping_service_return: true },
    fol_template_version: 5,
  },
};

let server: ChildProcess, posts: unknown[], templateUp: boolean, failNext: boolean, release: () => void;

test.beforeAll(async () => {
  test.setTimeout(150_000);
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3101", "-H", "127.0.0.1"], {
    env: { ...process.env, ...e2eEnv, NODE_OPTIONS: "--import ./e2e/guard-network.mjs", SMART_COOLER_GUIDED_CHECKOUT: "true" },
    stdio: "ignore",
  });
  await expect.poll(() => fetch(`${ENABLED}/`).then((r) => r.status, () => 0), { timeout: 120_000 }).toBe(200);
});
test.afterAll(() => { server.kill(); });

test.beforeEach(async ({ page, request, blockedRequests: _ }) => {
  [posts, templateUp, failNext] = [[], true, false];
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await request.post(`${MOCK}/rest/v1/smart_cooler_machines`, {
    data: { id: MACHINE, name: "Synthetic Cooler", price_cents: 400000, active: true },
  });
  await page.route("**/api/coffee/products", (route) =>
    route.fulfill({ json: { products: [{ id: "synthetic-beans", name: "Synthetic Beans", price: 20 }] } }));
  const template = { version: 5, title: "Synthetic Agreement", content_html: "<p>Synthetic terms</p><p>Five Hundred Dollars ($500.00) per brewer per month</p>" };
  await page.route("**/api/smart-coolers/coffee-agreement", (route) =>
    route.fulfill(templateUp ? { json: { template } } : { status: 503, json: { error: "No active agreement template" } }));
  await page.route("**/api/smart-coolers/machines/*/checkout", async (route) => {
    posts.push(route.request().postDataJSON());
    const fail = failNext;
    failNext = false;
    if (fail) return route.fulfill({ status: 500, json: { error: "Synthetic failure" } });
    await pending;
    await route.fulfill({ json: { invoiceSent: true, invoiceId: "synthetic" } });
  });
});

const field = (page: Page, name: string) => page.locator("main form").getByLabel(name, { exact: true });
const next = (page: Page) => page.getByRole("button", { name: "Continue", exact: true }).click();
const heading = (page: Page, n: number) => expect(page.getByRole("heading", { name: `Step ${n} of 6` })).toBeVisible();
const submitButton = (page: Page) => page.locator('main form button[type="submit"]');
const forceSubmit = (page: Page) => page.locator("main form").evaluate((f: HTMLFormElement) => f.requestSubmit());
const nextTo = async (page: Page, n: number) => { await next(page); await heading(page, n); };

async function fillContact(page: Page) {
  await field(page, "Full name").fill(CONTACT.full_name);
  await field(page, "Email").fill(CONTACT.email);
}
// Direct checkout can show machine and coffee City, State, and ZIP together; the coffee fields come last.
async function fillAddress(page: Page, street: string, address: typeof DELIVERY) {
  await field(page, street).fill(address.delivery_address);
  for (const [name, value] of [["City", address.delivery_city], ["State", address.delivery_state], ["ZIP", address.delivery_zip]]) await field(page, name).last().fill(value);
}
async function fillDelivery(page: Page) {
  await fillAddress(page, "Street address", DELIVERY);
  await page.getByLabel(/White-glove/).check();
  await page.getByLabel(/Haul away/).check();
}
async function fillCoffee(page: Page) {
  await page.getByLabel("Coffee ships to the same delivery address").uncheck();
  await fillAddress(page, "Coffee street address", COFFEE_ADDRESS);
  await page.getByRole("button", { name: "+", exact: true }).click();
  for (const ack of ACKS) await page.getByLabel(ack).check();
  await page.getByPlaceholder("Your full name").fill("Synthetic Signer");
}
/** Activates the final control repeatedly while the response is held, then checks one request went out. */
async function placeOnce(page: Page, body: object) {
  const guided = page.url().startsWith(ENABLED);
  const back = page.getByRole("button", { name: "Back", exact: true });
  await submitButton(page).dblclick();
  await expect(submitButton(page)).toBeDisabled();
  await forceSubmit(page);
  if (guided) {
    await expect(back).toBeDisabled();
    await back.click({ force: true });
    await heading(page, 6);
  }
  release();
  await expect(page.getByText("Invoice sent")).toBeVisible();
  await expect(submitButton(page)).toBeDisabled();
  if (guided) {
    await expect(page.getByText("Order placed. This checkout is complete.")).toBeVisible();
    await expect(back).toHaveCount(0);
    await heading(page, 6);
  }
  expect(posts).toStrictEqual([body]);
}
async function startGuided(page: Page) {
  await page.goto(`${ENABLED}${PATH}?checkout=guided`, { waitUntil: "networkidle" });
  await heading(page, 1);
}
async function expectSignatureNotStored(page: Page) {
  await page.reload();
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  expect(stored + page.url()).not.toContain("Synthetic Signer");
}

test("guided mode needs both the switch and the explicit selection", async ({ page }) => {
  for (const url of [PATH, `${PATH}?checkout=guided`, `${ENABLED}${PATH}`]) {
    await page.goto(url);
    await expect(page.getByRole("heading", { name: "Your details" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Continue to payment/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Step 1 of 6/ })).toHaveCount(0);
  }
});

for (const [name, body] of [["machine only", MACHINE_ONLY], ["machine plus coffee", WITH_COFFEE]] as const) {
  test(`direct checkout keeps the request contract: ${name}`, async ({ page }) => {
    await page.goto(PATH, { waitUntil: "networkidle" });
    await fillContact(page);
    await fillDelivery(page);
    if (body.coffee_requested) {
      await page.getByLabel("Yes, add coffee service").check();
      await fillCoffee(page);
    }
    await placeOnce(page, body);
  });
}

test("guided machine-only order: validation, financing, review edits, one request", async ({ page }) => {
  await startGuided(page);
  await expect(page.getByTestId("financing-fab")).toBeHidden();
  await field(page, "Full name").press("Enter");
  await nextTo(page, 1);
  await field(page, "Full name").fill(CONTACT.full_name);
  await field(page, "Email").fill("buyer@");
  await nextTo(page, 1);
  await fillContact(page);
  await field(page, "Email").press("Enter");
  await next(page);
  await nextTo(page, 2);
  await fillDelivery(page);
  await field(page, "ZIP").press("Enter");
  await next(page);
  await expect(page.getByRole("radio", { name: "Pay in full" })).not.toBeChecked();
  await page.getByRole("radio", { name: "Financing" }).check();
  await page.getByRole("radio", { name: "Financing" }).press("Enter");
  await nextTo(page, 3);
  await expect(page.getByText("Financing is coming soon here")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(PATH);
  await page.getByRole("radio", { name: "Pay in full" }).check();
  await next(page);
  await expect(page.getByLabel("No coffee for now")).toBeChecked();
  // Configure and sign coffee, then remove it: the order below must be machine-only.
  await page.getByLabel("Yes, add coffee service").check();
  await fillCoffee(page);
  await page.getByLabel("No coffee for now").check();
  await next(page);
  const review = page.getByTestId("order-review");
  await expect(review).toContainText(CONTACT.email);
  await expect(review).toContainText("Haul-away: yes");
  await forceSubmit(page);
  for (const name of ["Edited Buyer", CONTACT.full_name]) {
    await page.getByRole("button", { name: "Edit Contact" }).click();
    await field(page, "Full name").fill(name);
    for (let step = 1; step < 5; step++) await next(page);
    await expect(review).toContainText(name);
  }
  await nextTo(page, 6);
  expect(posts).toHaveLength(0);
  // A failed request unlocks navigation and leaves retrying to the customer.
  failNext = true;
  await submitButton(page).click();
  await expect(page.getByText("Synthetic failure")).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await heading(page, 5);
  await next(page);
  expect(posts).toStrictEqual([MACHINE_ONLY]);
  posts = [];
  await placeOnce(page, MACHINE_ONLY);
  expect(posts[0]).not.toHaveProperty("coffee");
  await expectSignatureNotStored(page);
});

test("guided coffee needs the agreement and consent, and skipping discards both", async ({ page }) => {
  templateUp = false;
  await startGuided(page);
  await fillContact(page);
  await next(page);
  await fillDelivery(page);
  await next(page);
  await page.getByRole("radio", { name: "Pay in full" }).check();
  await next(page);
  await page.getByLabel("Yes, add coffee service").check();
  await expect(page.getByText("We couldn't load the coffee agreement")).toBeVisible();
  await nextTo(page, 4);
  templateUp = true;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Synthetic terms")).toBeVisible();
  await fillCoffee(page);
  for (const ack of ACKS) {
    await page.getByLabel(ack).uncheck();
    await nextTo(page, 4);
    await page.getByLabel(ack).check();
  }
  await page.getByPlaceholder("Your full name").fill(" ");
  await nextTo(page, 4);

  await page.getByLabel("No coffee for now").check();
  await page.getByLabel("Yes, add coffee service").check();
  for (const ack of ACKS) await expect(page.getByLabel(ack)).not.toBeChecked();
  await expect(page.getByPlaceholder("Your full name")).toHaveValue("");
  await fillCoffee(page);
  await next(page);
  await expect(page.getByTestId("order-review")).toContainText("Synthetic Beans × 1: $20");
  await expect(page.getByTestId("order-review")).toContainText("Ships to 2 Sample Road");
  await next(page);
  expect(posts).toHaveLength(0);
  await placeOnce(page, WITH_COFFEE);
  await expectSignatureNotStored(page);
});
