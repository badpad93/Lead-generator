import { readdirSync, readFileSync } from "node:fs";
import { act, createElement, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GuidedOrderProgress } from "@/app/components/experience/GuidedOrderProgress";
import { GuidedOrderProvider, useGuidedOrder } from "@/app/components/experience/GuidedOrderProvider";
import { CONTACT_FIELDS, contactErrors, createDraft, createGuidedOrderStore, decodeResume, encodeResume, ENTRY_DEFAULTS, parseSelection, reduce,
  resolveHandoff, selectRecap, STEPS, STORAGE_KEY, TTL_MS, type Action, type Catalog, type CoolerCatalogId, type Draft, type Inputs, type MachineListingId } from "./guidedOrder";
const COOLER = "11111111-1111-4111-8111-111111111111";
const LISTING = "22222222-2222-4222-8222-222222222222";
const INACTIVE = "33333333-3333-4333-8333-333333333333";
const catalog: Catalog = {
  smart_cooler: [{ id: COOLER, active: true, checkoutEligible: true }, { id: INACTIVE, active: false }, { id: "fallback-0", active: true }],
  machine_listing: [{ id: LISTING, active: true, checkoutEligible: true }],
};
// The phone digits are built at runtime so diff redaction cannot mask the fixture.
const contact = ["Test Person", "test@example.com", "5".repeat(10),"1 Example St", "Testville", "TX", "75001"];
const answers: Action[] = [
  { type: "select", kind: "smart_cooler", id: COOLER },
  ...CONTACT_FIELDS.map((field, i): Action => ({ type: "contact", field, value: contact[i] })),
  { type: "payment", value: "financing" }, { type: "coffee", value: "skip" },
];
const run = (actions: Action[], draft = createDraft()) => actions.reduce((d, a) => reduce(d, a, catalog), draft);
const reviewed = (extra: Action[] = []) => run([...answers, ...extra, { type: "go", step: "review" }, { type: "confirmReview" }]);

function fakeStorage(initial?: string) {
  const data = new Map(initial ? [[STORAGE_KEY, initial]] : []);
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
}
const blocked = () => { throw new Error("blocked"); };
const guest: Inputs = { scope: "active", auth: { status: "guest" }, catalog };
const user = (userId: string, sessionId = "s1"): Inputs => ({ ...guest, auth: { status: "authenticated", userId, sessionId } });
function mount(inputs: Inputs, storage = fakeStorage(), now = () => 1000) {
  const store = createGuidedOrderStore(() => storage, now);
  store.sync(inputs);
  return { store, storage, draft: () => store.getState().draft };
}
const saved = () => encodeResume(reviewed(), 1000 + TTL_MS);
type Store = ReturnType<typeof createGuidedOrderStore>;
type Journey = ReturnType<typeof useGuidedOrder>;
const ignore = () => {};
describe("reducer and handoff", () => {
  it("has six ordered steps, requires valid fields, retains answers on back/edit, and only coffee is skippable", () => {
    expect(STEPS).toEqual(["equipment", "contact", "payment", "coffee", "review", "action"]);
    expect(Object.keys(ENTRY_DEFAULTS)).toEqual(["equipment", "financing", "coffee"]);
    expect(reduce(createDraft(), { type: "go", step: "review" }).step).toBe("equipment");
    expect(contactErrors(run(answers).contact)).toEqual([]);
    const bad = run([...answers, { type: "contact", field: "email", value: "nope" }, { type: "go", step: "payment" }]);
    expect(bad.step).toBe("equipment");
    const back = run([{ type: "go", step: "review" }, { type: "back" }, { type: "back" }], run(answers));
    expect(back).toMatchObject({ step: "payment", coffee: "skip", payment: "financing", contact: { city: "Testville" } });
    expect(run(answers.slice(0, -2)).payment).toBeNull();
  });
  it("keeps a current recap and invalidates review and handoff when the selection changes", () => {
    const done = reviewed();
    expect(done).toMatchObject({ step: "review", reviewed: true });
    const changed = reduce(done, { type: "select", kind: "machine_listing", id: LISTING }, catalog);
    expect(changed.reviewed).toBe(false);
    expect(resolveHandoff(changed, catalog, "financing")).toBeNull();
    expect(selectRecap(changed)[0].value).toBe(`machine listing ${LISTING}`);
  });
  it("rejects fallback, malformed, inactive, unknown and wrong-catalog ids", () => {
    for (const id of ["fallback-0", "../x", INACTIVE, LISTING, "44444444-4444-4444-8444-444444444444"]) expect(parseSelection("smart_cooler", id, catalog)).toBeNull();
    expect(parseSelection("machine_listing", COOLER, catalog)).toBeNull();
    // @ts-expect-error a listing id is not a cooler catalog id
    const wrong: CoolerCatalogId = LISTING as MachineListingId;
    expect(wrong).toBe(LISTING);
  });
  it("emits only mapped destinations, and checkout only with explicit eligibility", () => {
    const done = reviewed();
    expect(resolveHandoff(done, catalog, "checkout")).toBe(`/smart-coolers/${COOLER}/checkout`);
    expect(resolveHandoff(done, catalog, "financing")).toBe("/financing");
    const listing = reviewed([{ type: "select", kind: "machine_listing", id: LISTING }]);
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
    expect(JSON.parse(raw)).toEqual({ v: 1, exp: 1000 + TTL_MS, step: "equipment", equipment: { kind: "smart_cooler", id: COOLER }, payment: "undecided", coffee: "skip" });
    expect(raw).not.toContain("example");
  });
  it("rejects malformed, oversized, unsupported, future-dated and expired records", () => {
    const record = JSON.parse(saved());
    const bad = ["{", "null", "7", saved() + " ".repeat(512), JSON.stringify({ ...record, v: 2 })];
    bad.push(encodeResume(reviewed(), 1001 + TTL_MS), encodeResume(reviewed(), 1000));
    for (const raw of bad) expect(decodeResume(raw, catalog, 1000)).toBeNull();
  });
  it("rejects missing fields, wrong types and unknown enum values", () => {
    const record = JSON.parse(saved());
    const patches: object[] = Object.keys(record).map((field) => ({ [field]: undefined }));
    patches.push({ step: "pay" }, { payment: "approved" }, { coffee: true }, { exp: "9999" }, { equipment: "x" });
    patches.push({ equipment: { kind: "other", id: COOLER } }, { equipment: { kind: "smart_cooler", id: 7 } });
    patches.push({ equipment: { kind: "smart_cooler", id: "fallback-0" } }, { equipment: { kind: "smart_cooler", id: "../x" } });
    for (const patch of patches) expect(decodeResume(JSON.stringify({ ...record, ...patch }), catalog, 1000)).toBeNull();
  });
  it.each([
    ["inactive", "smart_cooler", INACTIVE], ["unknown", "smart_cooler", "44444444-4444-4444-8444-444444444444"],
    ["wrong-catalog", "smart_cooler", LISTING], ["wrong-kind", "machine_listing", COOLER],
  ])("discards a well-formed %s selection but keeps the record", (_name, kind, id) => { // Unlike malformed records.
    const raw = JSON.stringify({ ...JSON.parse(saved()), equipment: { kind, id } });
    expect(decodeResume(raw, catalog, 1000)?.draft).toMatchObject({ equipment: null, step: "equipment", payment: "financing" });
  });
  it("validates selection against the current catalog, not one carried by the action", () => {
    const { store, storage, draft } = mount(guest);
    store.sync({ ...guest, catalog: { ...catalog, smart_cooler: [] } });
    const stale = { type: "select" as const, kind: "smart_cooler" as const, id: COOLER, catalog };
    store.dispatch(stale);
    expect(draft().equipment).toBeNull();
    expect(storage.data.size).toBe(0);
  });
  it("restores without contact or review, clamped, and drops stale ids", () => {
    const { draft } = mount(guest, fakeStorage(saved()));
    expect(draft()).toMatchObject({ step: "contact", reviewed: false, contact: { name: "", address: "" } });
    expect(draft().equipment?.id).toBe(COOLER);
    const gone = mount({ ...guest, catalog: { ...catalog, smart_cooler: [] } }, fakeStorage(saved()));
    expect(gone.draft()).toMatchObject({ equipment: null, step: "equipment" });
  });
  it("keeps working in memory when storage throws", () => {
    const store = createGuidedOrderStore(blocked);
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
    expect([draft(), storage.data.size]).toEqual([createDraft(), 0]);
  });
  it.each([["logout", guest], ["account switch", user("b")]])("clears on %s", (_name, next) => {
    const { store, storage, draft } = mount(user("a"));
    answers.forEach(store.dispatch);
    expect(storage.data.size).toBe(0);
    storage.data.set(STORAGE_KEY, saved());
    store.sync(next);
    expect([draft(), storage.data.size]).toEqual([createDraft(), 0]);
  });
  it.each(["active", "inactive"] as const)("never restores after logout when removal fails (%s before)", (scope) => {
    const { store, draft } = mount({ ...user("a"), scope }, { ...fakeStorage(saved()), removeItem: blocked });
    store.sync(guest);
    expect(draft()).toEqual(createDraft());
  });
  it("does not hydrate while unresolved or authenticated", () => {
    const waiting = mount({ ...guest, auth: { status: "unresolved" } }, fakeStorage(saved()));
    expect(waiting.draft()).toEqual(createDraft());
    expect(waiting.storage.data.size).toBe(1);
    expect(mount(user("a"), fakeStorage(saved())).draft()).toEqual(createDraft());
  });
  it.each(["inactive", "excluded"] as const)("never touches storage when %s", (scope) => {
    const access = vi.fn(() => fakeStorage());
    const store = createGuidedOrderStore(access);
    store.sync({ ...guest, scope });
    answers.forEach(store.dispatch);
    store.complete();
    expect(access).not.toHaveBeenCalled();
    expect(store.getState().draft).toEqual(createDraft());
  });
  it("prefills blank allowlisted fields from a matching verified profile only", () => {
    const profile = { userId: "a", sessionId: "s1", verified: true, full_name: "Profile Name", city: "Profile City", role: "admin" };
    const { store, draft } = mount(user("a"));
    store.dispatch({ type: "contact", field: "city", value: "" });
    store.sync({ ...user("a"), profile });
    expect(draft().contact).toEqual({ ...createDraft().contact, name: "Profile Name" });
    expect(draft().reviewed).toBe(false);
    for (const stale of [{ ...profile, userId: "b" }, { ...profile, verified: false }]) expect(mount({ ...user("a"), profile: stale }).draft()).toEqual(createDraft());
    store.sync(guest);
    store.sync({ ...user("a", "s2"), profile }); // A delayed response from the earlier session.
    expect(draft()).toEqual(createDraft());
  });
});
/** Mounts the real provider with effects. It renders no DOM nodes, so a stub container is enough. */
function mountProvider(initial: Inputs, entry: "equipment" | "financing" | "coffee" = "equipment") {
  const storage = fakeStorage();
  const access = vi.fn(() => storage);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", { HTMLIFrameElement: class {}, get sessionStorage() { return access(); } });
  const ownerDocument = { nodeType: 9, addEventListener: ignore };
  const container = { nodeType: 1, nodeName: "DIV", tagName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", addEventListener: ignore, ownerDocument };
  const root = createRoot(container as unknown as Element);
  let journey: Journey | undefined;
  function Probe({ onCommit }: { onCommit: (j: Journey) => void }) {
    const value = useGuidedOrder();
    useLayoutEffect(() => onCommit((journey = value)));
    return null;
  }
  const render = (inputs: Inputs, onCommit: (j: Journey) => void = ignore) =>
    act(() => root.render(createElement(GuidedOrderProvider, { ...inputs, entry, ...{ children: createElement(Probe, { onCommit }) } })));
  render(initial);
  const get = () => journey!;
  const send = (...actions: Action[]) => actions.forEach((action) => act(() => get().dispatch(action)));
  return { render, get, send, access, unmount: () => act(() => root.unmount()) };
}
/** What a child that kept old callbacks would do. */
const misuse = (journey: Journey) => { journey.dispatch({ type: "payment", value: "pay_in_full" }); journey.complete(); };
describe("mounted provider", () => {
  afterEach(() => void vi.unstubAllGlobals());
  it.each([
    ["excluded scope", guest, { ...guest, scope: "excluded" as const }], ["inactive scope", guest, { ...guest, scope: "inactive" as const }],
    ["unresolved auth", guest, { ...guest, auth: { status: "unresolved" as const } }], ["account switch", user("a"), user("b")],
    ["new session", user("a"), user("a", "s2")], ["sign-in", guest, user("a")], ["logout", user("a"), guest],
  ])("ignores retained callbacks across %s, before and after effects sync", (_name, from, to) => {
    const app = mountProvider(from);
    app.send(...answers);
    const retained = app.get();
    expect(retained.draft.equipment?.id).toBe(COOLER);
    let touched: number | null = null;
    app.render(to, (fresh) => {
      if (touched !== null) return;
      const before = app.access.mock.calls.length;
      misuse(retained);
      misuse(fresh);
      touched = app.access.mock.calls.length - before;
    });
    expect(touched).toBe(0);
    const draft = app.get().draft;
    const calls = app.access.mock.calls.length;
    act(() => misuse(retained));
    expect(app.access.mock.calls.length).toBe(calls);
    expect(app.get().draft).toEqual(draft);
    expect(draft.payment).not.toBe("pay_in_full");
    app.unmount();
  });
  it("retires callbacks on unmount", () => {
    const app = mountProvider(guest);
    app.send(...answers);
    const retained = app.get();
    app.unmount();
    const calls = app.access.mock.calls.length;
    misuse(retained);
    expect(app.access.mock.calls.length).toBe(calls);
  });
  it.each(["equipment", "financing", "coffee"] as const)("walks the six steps from the %s entry", (entry) => {
    const app = mountProvider(guest, entry);
    expect([app.get().draft, app.get().suggested]).toEqual([createDraft(), ENTRY_DEFAULTS[entry]]);
    const next: Action = { type: "next" };
    const blockedAt = (step: string) => { app.send(next); expect(app.get().draft.step).toBe(step); };
    const handoff = () => resolveHandoff(app.get().draft, catalog, "financing");
    blockedAt("equipment");
    app.send(answers[0], next);
    blockedAt("contact");
    app.send(...answers.slice(1, -2), next);
    blockedAt("payment");
    app.send(answers.at(-2)!, next);
    blockedAt("coffee");
    app.send(answers.at(-1)!, next);
    blockedAt("review");
    expect(handoff()).toBeNull();
    app.send({ type: "confirmReview" }, next);
    expect([app.get().draft.step, handoff()]).toEqual(["action", "/financing"]);
    app.send({ type: "back" }, { type: "go", step: "contact" }, { type: "contact", field: "city", value: "Newtown" });
    expect(app.get().draft).toMatchObject({ reviewed: false, payment: "financing", coffee: "skip" });
    expect(selectRecap(app.get().draft)[1].value).toContain("Newtown");
    expect(handoff()).toBeNull();
    app.unmount();
  });
});
describe("markup and isolation", () => {
  const render = (draft: Draft) => {
    const props = { draft, retention: "tab" as const, onStep: ignore, children: "slot" };
    return renderToStaticMarkup(createElement(GuidedOrderProgress, props));
  };
  it("renders labelled ordered progress, recap, limitations and native controls", () => {
    const html = render(reviewed());
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    const expected = ['<ol aria-label="Order steps"', "Step 5 of 6: Review</span><span> (current)", 'aria-label="Go to step 1: Equipment"',
      'role="status"', "Your recap", "not an order or a financing application", "re-enter contact and address"];
    for (const text of expected) expect(html).toContain(text);
    expect(html.match(/<button/g)).toHaveLength(html.match(/<button type="button"/g)!.length);
  });
  it("is not imported by any other source file", () => {
    const importers = readdirSync("src", { recursive: true, encoding: "utf8" })
      .filter((path) => /\.tsx?$/.test(path) && !/guidedOrder|GuidedOrder/.test(path))
      .filter((path) => /(from|import\()\s*["'][^"']*[gG]uidedOrder/.test(readFileSync(`src/${path}`, "utf8")));
    expect(importers).toEqual([]);
  });
});
