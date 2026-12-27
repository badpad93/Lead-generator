import { readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GuidedOrderProgress } from "@/app/components/experience/GuidedOrderProgress";
import { GuidedOrderProvider, useGuidedOrder } from "@/app/components/experience/GuidedOrderProvider";
import {
  CONTACT_FIELDS, createDraft, createGuidedOrderStore, decodeResume, encodeResume, ENTRY_DEFAULTS, parseSelection,
  reduce, resolveHandoff, selectRecap, STEPS, STORAGE_KEY, TTL_MS,
  type Action, type Catalog, type CoolerCatalogId, type Draft, type Inputs, type MachineListingId,
} from "./guidedOrder";

const COOLER = "11111111-1111-4111-8111-111111111111";
const LISTING = "22222222-2222-4222-8222-222222222222";
const INACTIVE = "33333333-3333-4333-8333-333333333333";
const catalog: Catalog = {
  smart_cooler: [{ id: COOLER, active: true, checkoutEligible: true }, { id: INACTIVE, active: false }, { id: "fallback-0", active: true }],
  machine_listing: [{ id: LISTING, active: true, checkoutEligible: true }],
};
const contact = ["Test Person", "test@example.com", "555-010-0199", "1 Example St", "Testville", "TX", "75001"];
const answers: Action[] = [
  { type: "select", kind: "smart_cooler", id: COOLER, catalog },
  ...CONTACT_FIELDS.map((field, i): Action => ({ type: "contact", field, value: contact[i] })),
  { type: "payment", value: "financing" },
  { type: "coffee", value: "skip" },
];
const run = (actions: Action[], draft = createDraft()) => actions.reduce(reduce, draft);
const reviewed = (extra: Action[] = []) => run([...answers, ...extra, { type: "go", step: "review" }, { type: "confirmReview" }]);

function fakeStorage(initial?: string) {
  const data = new Map(initial ? [[STORAGE_KEY, initial]] : []);
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}
const guest: Inputs = { scope: "active", auth: { status: "guest" }, catalog };
const user = (userId: string): Inputs => ({ ...guest, auth: { status: "authenticated", userId } });
function mount(inputs: Inputs, storage = fakeStorage(), now = () => 1000) {
  const store = createGuidedOrderStore(() => storage, now);
  store.sync(inputs);
  return { store, storage, draft: () => store.getState().draft };
}
const saved = () => encodeResume(reviewed(), 1000 + TTL_MS);
type Store = ReturnType<typeof createGuidedOrderStore>;
describe("reducer and handoff", () => {
  it("runs the same six ordered steps from every entry, without completing any by default", () => {
    expect(STEPS).toEqual(["equipment", "contact", "payment", "coffee", "review", "action"]);
    expect(Object.keys(ENTRY_DEFAULTS)).toEqual(["equipment", "financing", "coffee"]);
    expect(reduce(createDraft(), { type: "next" }).step).toBe("equipment");
    expect(reduce(createDraft(), { type: "go", step: "review" }).step).toBe("equipment");
  });

  it("requires valid fields, retains answers on back/edit, and only coffee is skippable", () => {
    const bad = run([...answers, { type: "contact", field: "email", value: "nope" }, { type: "go", step: "payment" }]);
    expect(bad.step).toBe("equipment");
    const back = run([{ type: "go", step: "review" }, { type: "back" }, { type: "back" }], run(answers));
    expect(back).toMatchObject({ step: "payment", coffee: "skip", payment: "financing", contact: { city: "Testville" } });
    expect(run(answers.slice(0, -2)).payment).toBeNull();
  });

  it("keeps a current recap and invalidates review and handoff when the selection changes", () => {
    const done = reviewed();
    expect(done).toMatchObject({ step: "review", reviewed: true });
    const changed = reduce(done, { type: "select", kind: "machine_listing", id: LISTING, catalog });
    expect(changed.reviewed).toBe(false);
    expect(resolveHandoff(changed, catalog, "financing")).toBeNull();
    expect(selectRecap(changed)[0].value).toBe(`machine listing ${LISTING}`);
  });

  it("rejects fallback, malformed, inactive, unknown and wrong-catalog ids", () => {
    for (const id of ["fallback-0", "../x", INACTIVE, LISTING, "44444444-4444-4444-8444-444444444444"]) {
      expect(parseSelection("smart_cooler", id, catalog)).toBeNull();
    }
    expect(parseSelection("machine_listing", COOLER, catalog)).toBeNull();
    // @ts-expect-error a listing id is not a cooler catalog id
    const wrong: CoolerCatalogId = LISTING as MachineListingId;
    expect(wrong).toBe(LISTING);
  });

  it("emits only mapped destinations, and checkout only with explicit eligibility", () => {
    const done = reviewed();
    expect(resolveHandoff(done, catalog, "checkout")).toBe(`/smart-coolers/${COOLER}/checkout`);
    expect(resolveHandoff(done, catalog, "financing")).toBe("/financing");
    const listing = reviewed([{ type: "select", kind: "machine_listing", id: LISTING, catalog }]);
    expect(resolveHandoff(listing, catalog, "checkout")).toBe(`/machines-for-sale/${LISTING}/checkout`);
    const ineligible: Catalog = { ...catalog, smart_cooler: [{ id: COOLER, active: true }] };
    expect(resolveHandoff(done, ineligible, "checkout")).toBeNull();
    expect(resolveHandoff(done, catalog, "https://example.com")).toBeNull();
    expect(resolveHandoff(done, catalog, "/admin")).toBeNull();
  });
});

describe("resume", () => {
  it("serializes exactly the allowlist with a fixed expiry", () => {
    let time = 1000;
    const { store, storage } = mount(guest, fakeStorage(), () => time);
    answers.forEach(store.dispatch);
    time = 5000;
    store.dispatch({ type: "payment", value: "undecided" });
    const raw = storage.data.get(STORAGE_KEY) ?? "";
    expect(JSON.parse(raw)).toEqual({
      v: 1, exp: 1000 + TTL_MS, step: "equipment", equipment: { kind: "smart_cooler", id: COOLER },
      payment: "undecided", coffee: "skip",
    });
    expect(raw).not.toContain("example");
  });

  it("rejects malformed, oversized, unsupported, future-dated and expired records", () => {
    const record = JSON.parse(saved());
    const bad = ["{", "null", "7", saved() + " ".repeat(512), JSON.stringify({ ...record, v: 2 })];
    bad.push(encodeResume(reviewed(), 1001 + TTL_MS), encodeResume(reviewed(), 1000));
    for (const raw of bad) expect(decodeResume(raw, catalog, 1000)).toBeNull();
  });

  it("restores without contact or review, clamped, and drops stale ids", () => {
    const { draft } = mount(guest, fakeStorage(saved()));
    expect(draft()).toMatchObject({ step: "contact", reviewed: false, contact: { name: "", address: "" } });
    expect(draft().equipment?.id).toBe(COOLER);
    const gone = mount({ ...guest, catalog: { ...catalog, smart_cooler: [] } }, fakeStorage(saved()));
    expect(gone.draft()).toMatchObject({ equipment: null, step: "equipment" });
  });

  it("keeps working in memory when storage throws", () => {
    const store = createGuidedOrderStore(() => {
      throw new Error("blocked");
    });
    store.sync(guest);
    answers.forEach(store.dispatch);
    expect(store.getState().draft.equipment?.id).toBe(COOLER);
  });
});

describe("lifecycle and prefill", () => {
  it.each([
    ["completion", (s: Store) => s.complete()],
    ["sign-in", (s: Store) => s.sync(user("a"))],
  ])("clears memory and storage on %s", (_name, end) => {
    const { store, storage, draft } = mount(guest);
    answers.forEach(store.dispatch);
    end(store);
    expect(draft()).toEqual(createDraft());
    expect(storage.data.size).toBe(0);
  });

  it("clears on logout and account switch", () => {
    for (const next of [guest, user("b")]) {
      const { store, storage, draft } = mount(user("a"));
      answers.forEach(store.dispatch);
      expect(storage.data.size).toBe(0);
      storage.data.set(STORAGE_KEY, saved());
      store.sync(next);
      expect(draft()).toEqual(createDraft());
      expect(storage.data.size).toBe(0);
    }
  });

  it("does not hydrate while unresolved or authenticated", () => {
    const waiting = mount({ ...guest, auth: { status: "unresolved" } }, fakeStorage(saved()));
    expect(waiting.draft()).toEqual(createDraft());
    expect(waiting.storage.data.size).toBe(1);
    expect(mount(user("a"), fakeStorage(saved())).draft()).toEqual(createDraft());
  });

  it.each(["inactive", "excluded"] as const)("never touches storage when %s", (scope) => {
    let reads = 0;
    const store = createGuidedOrderStore(() => {
      reads += 1;
      return fakeStorage();
    });
    store.sync({ ...guest, scope });
    answers.forEach(store.dispatch);
    store.complete();
    expect(reads).toBe(0);
    expect(store.getState().draft).toEqual(createDraft());
  });

  it("prefills blank allowlisted fields from a matching verified profile only", () => {
    const profile = { userId: "a", verified: true, full_name: "Profile Name", city: "Profile City", role: "admin" };
    const { store, draft } = mount(user("a"));
    store.dispatch({ type: "contact", field: "city", value: "" });
    store.sync({ ...user("a"), profile });
    expect(draft().contact).toEqual({ ...createDraft().contact, name: "Profile Name" });
    expect(draft().reviewed).toBe(false);
    for (const stale of [{ ...profile, userId: "b" }, { ...profile, verified: false }]) {
      expect(mount({ ...user("a"), profile: stale }).draft()).toEqual(createDraft());
    }
  });
});

describe("markup and isolation", () => {
  const render = (draft: Draft) => {
    const props = { draft, retention: "tab" as const, onStep: () => {}, children: "slot" };
    return renderToStaticMarkup(createElement(GuidedOrderProgress, props));
  };

  it("renders labelled ordered progress, recap, limitations and native controls", () => {
    const html = render(reviewed());
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html).toContain('<ol aria-label="Order steps"');
    expect(html).toContain("Step 5 of 6: Review</span><span> (current)");
    expect(html).toContain('aria-label="Go to step 1: Equipment"');
    expect(html).toContain('role="status"');
    expect(html).toContain("Your recap");
    expect(html).toContain("not an order or a financing application");
    expect(html).toContain("re-enter contact and address");
    expect(html.match(/<button/g)).toHaveLength(html.match(/<button type="button"/g)!.length);
  });

  it.each(["equipment", "financing", "coffee"] as const)("starts the same fresh flow from the %s entry", (entry) => {
    const Probe = () => createElement("p", null, JSON.stringify([useGuidedOrder().draft, useGuidedOrder().suggested]));
    const props = { ...guest, entry, children: createElement(Probe) };
    const html = renderToStaticMarkup(createElement(GuidedOrderProvider, props)).replaceAll("&quot;", '"');
    expect(html).toBe(`<p>${JSON.stringify([createDraft(), ENTRY_DEFAULTS[entry]])}</p>`);
  });

  it("is not imported by any other source file", () => {
    const importers = readdirSync("src", { recursive: true, encoding: "utf8" })
      .filter((path) => /\.tsx?$/.test(path) && !/guidedOrder|GuidedOrder/.test(path))
      .filter((path) => /(from|import\()\s*["'][^"']*[gG]uidedOrder/.test(readFileSync(`src/${path}`, "utf8")));
    expect(importers).toEqual([]);
  });
});
