/** Guided-order session contract. Nothing here navigates, submits, or calls an API. */
export const STEPS = ["equipment", "contact", "payment", "coffee", "review", "action"] as const;
export type Step = (typeof STEPS)[number];
export const STEP_LABELS: Record<Step, string> = {
  equipment: "Equipment", contact: "Contact and delivery", payment: "Payment preference",
  coffee: "Coffee program (optional)", review: "Review", action: "Next action",
};
export type EntrySource = "equipment" | "financing" | "coffee";
const PAYMENTS = ["pay_in_full", "financing", "undecided"] as const;
const COFFEES = ["add", "skip"] as const;
export type Payment = (typeof PAYMENTS)[number];
export type Coffee = (typeof COFFEES)[number];
/** Suggested choices for an adapter to highlight. They complete no step and imply no eligibility. */
export const ENTRY_DEFAULTS: Record<EntrySource, { payment?: Payment; coffee?: Coffee }> = {
  equipment: {}, financing: { payment: "financing" }, coffee: { coffee: "add" },
};

declare const brand: unique symbol;
export type CoolerCatalogId = string & { [brand]: "cooler" };
export type MachineListingId = string & { [brand]: "listing" };
export type EquipmentSelection =
  | { kind: "smart_cooler"; id: CoolerCatalogId }
  | { kind: "machine_listing"; id: MachineListingId };
export type EquipmentKind = EquipmentSelection["kind"];
export interface CatalogEntry { id: string; active: boolean; checkoutEligible?: boolean }
export type Catalog = Record<EquipmentKind, readonly CatalogEntry[]>;

export const CONTACT_FIELDS = ["name", "email", "phone", "address", "city", "state", "zip"] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number];
export type Contact = Record<ContactField, string>;
const PATTERNS: Partial<Record<ContactField, RegExp>> = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, phone: /^(\D*\d){10,15}\D*$/, state: /^[a-z]{2}$/i, zip: /^\d{5}(-\d{4})?$/,
};
export function contactErrors(contact: Contact): ContactField[] {
  return CONTACT_FIELDS.filter((f) => !contact[f].trim() || !(PATTERNS[f]?.test(contact[f].trim()) ?? true));
}

export interface Draft {
  step: Step;
  equipment: EquipmentSelection | null;
  contact: Contact;
  /** Fields the user typed; profile prefill never overwrites them. */
  edited: ContactField[];
  payment: Payment | null;
  coffee: Coffee | null;
  reviewed: boolean;
}
export function createDraft(): Draft {
  const contact = Object.fromEntries(CONTACT_FIELDS.map((f) => [f, ""])) as Contact;
  return { step: "equipment", equipment: null, contact, edited: [], payment: null, coffee: null, reviewed: false };
}

const MET: Record<Step, (d: Draft) => boolean> = {
  equipment: (d) => d.equipment !== null,
  contact: (d) => contactErrors(d.contact).length === 0,
  payment: (d) => d.payment !== null,
  coffee: (d) => d.coffee !== null,
  review: (d) => d.reviewed,
  action: () => false,
};
export const firstUnmet = (d: Draft): number => STEPS.findIndex((s) => !MET[s](d));
function clamp(d: Draft): Draft {
  return { ...d, step: STEPS[Math.min(STEPS.indexOf(d.step), firstUnmet(d))] };
}
const change = (d: Draft, patch: Partial<Draft>): Draft => clamp({ ...d, ...patch, reviewed: false });

/** The only way to mint a selection: a UUID (so never a `fallback-N` id) that is active in the matching catalog. */
export function parseSelection(kind: unknown, id: unknown, catalog: Catalog | null): EquipmentSelection | null {
  if (kind !== "smart_cooler" && kind !== "machine_listing") return null;
  if (typeof id !== "string" || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) return null;
  const listed = catalog?.[kind].some((e) => e.id === id && e.active);
  return listed ? ({ kind, id } as EquipmentSelection) : null;
}

export type Action =
  | { type: "select"; kind: EquipmentKind; id: string; catalog: Catalog | null }
  | { type: "contact"; field: ContactField; value: string }
  | { type: "payment"; value: Payment }
  | { type: "coffee"; value: Coffee }
  | { type: "go"; step: Step }
  | { type: "next" | "back" | "confirmReview" };

type Handlers = { [T in Action["type"]]: (d: Draft, a: Extract<Action, { type: T }>) => Draft };
const HANDLERS: Handlers = {
  select: (d, a) => {
    const equipment = parseSelection(a.kind, a.id, a.catalog);
    return equipment ? change(d, { equipment }) : d;
  },
  contact: (d, a) => change(d, { contact: { ...d.contact, [a.field]: a.value }, edited: [...new Set([...d.edited, a.field])] }),
  payment: (d, a) => (PAYMENTS.includes(a.value) ? change(d, { payment: a.value }) : d),
  coffee: (d, a) => (COFFEES.includes(a.value) ? change(d, { coffee: a.value }) : d),
  go: (d, a) => (STEPS.indexOf(a.step) <= firstUnmet(d) ? { ...d, step: a.step } : d),
  next: (d) => clamp({ ...d, step: STEPS[STEPS.indexOf(d.step) + 1] ?? d.step }),
  back: (d) => ({ ...d, step: STEPS[STEPS.indexOf(d.step) - 1] ?? d.step }),
  confirmReview: (d) => (d.step === "review" && STEPS[firstUnmet(d)] === "review" ? { ...d, reviewed: true } : d),
};
export function reduce(draft: Draft, action: Action): Draft {
  return (HANDLERS[action.type] as (d: Draft, a: Action) => Draft)(draft, action);
}

export function selectRecap(d: Draft): { step: Step; value: string }[] {
  const equipment = d.equipment ? `${d.equipment.kind.replace("_", " ")} ${d.equipment.id}` : null;
  const contact = CONTACT_FIELDS.map((f) => d.contact[f]).filter(Boolean).join(", ");
  const values = [equipment, contact, d.payment?.replaceAll("_", " "), d.coffee];
  return values.map((value, i) => ({ step: STEPS[i], value: value || "Not provided" }));
}

const CHECKOUT: Record<EquipmentKind, (id: string) => string> = {
  smart_cooler: (id) => `/smart-coolers/${id}/checkout`,
  machine_listing: (id) => `/machines-for-sale/${id}/checkout`,
};
const isEligible = ({ kind, id }: EquipmentSelection, catalog: Catalog | null): boolean =>
  catalog?.[kind].some((e) => e.id === id && e.active && e.checkoutEligible === true) ?? false;
/** Returns a destination from the fixed map, or null. The caller decides whether to follow it. */
export function resolveHandoff(d: Draft, catalog: Catalog | null, target: string): string | null {
  const { equipment } = d;
  if (!equipment || STEPS[firstUnmet(d)] !== "action") return null;
  if (!parseSelection(equipment.kind, equipment.id, catalog)) return null;
  if (target === "financing") return "/financing";
  return target === "checkout" && isEligible(equipment, catalog) ? CHECKOUT[equipment.kind](equipment.id) : null;
}

export const STORAGE_KEY = "vc.guidedOrder.journey";
export const TTL_MS = 30 * 60 * 1000;
const MAX_CHARS = 512;
export function encodeResume(d: Draft, exp: number): string {
  const equipment = d.equipment && { kind: d.equipment.kind, id: d.equipment.id };
  return JSON.stringify({ v: 1, exp, step: d.step, equipment, payment: d.payment, coffee: d.coffee });
}
const oneOf = <T extends string>(list: readonly T[], value: unknown): T | null => list.find((v) => v === value) ?? null;
function parseRecord(raw: string): Record<string, unknown> | null {
  try {
    const record: unknown = raw.length <= MAX_CHARS ? JSON.parse(raw) : null;
    return typeof record === "object" ? (record as Record<string, unknown> | null) : null;
  } catch {
    return null;
  }
}
const isCurrent = (exp: unknown, now: number): exp is number =>
  typeof exp === "number" && exp > now && exp <= now + TTL_MS;
/** Treats the record as untrusted. Contact and review are never restored, so the step clamps behind them. */
export function decodeResume(raw: string, catalog: Catalog, now: number): { draft: Draft; exp: number } | null {
  const r = parseRecord(raw);
  const exp = r?.exp;
  if (r?.v !== 1 || !isCurrent(exp, now)) return null;
  const saved = Object(r.equipment) as { kind?: unknown; id?: unknown };
  const draft = clamp({
    ...createDraft(),
    step: oneOf(STEPS, r.step) ?? "equipment",
    equipment: parseSelection(saved.kind, saved.id, catalog),
    payment: oneOf(PAYMENTS, r.payment),
    coffee: oneOf(COFFEES, r.coffee),
  });
  return { draft, exp };
}

export type AuthState = { status: "unresolved" | "guest" } | { status: "authenticated"; userId: string };
export type VerifiedProfile = { userId: string; verified: boolean; full_name?: string | null } & Partial<
  Record<Exclude<ContactField, "name">, string | null>
>;
export interface Inputs {
  scope: "active" | "inactive" | "excluded";
  auth: AuthState;
  /** Active public catalog; null while it is loading. */
  catalog: Catalog | null;
  profile?: VerifiedProfile | null;
}
export function identityOf(auth: AuthState): string | null {
  if (auth.status === "authenticated") return `user:${auth.userId}`;
  return auth.status === "guest" ? "guest" : null;
}

const ownProfile = ({ auth, profile }: Inputs): VerifiedProfile | null =>
  auth.status === "authenticated" && profile?.verified && profile.userId === auth.userId ? profile : null;
function applyProfile(d: Draft, inputs: Inputs): Draft {
  const profile = ownProfile(inputs);
  if (!profile) return d;
  const contact = { ...d.contact };
  for (const field of CONTACT_FIELDS) {
    const value = profile[field === "name" ? "full_name" : field];
    if (typeof value === "string" && !contact[field] && !d.edited.includes(field)) contact[field] = value;
  }
  return CONTACT_FIELDS.some((f) => contact[f] !== d.contact[f]) ? change(d, { contact }) : d;
}
function revalidate(d: Draft, catalog: Catalog | null): Draft {
  const { equipment } = d;
  if (!catalog || !equipment || parseSelection(equipment.kind, equipment.id, catalog)) return d;
  return change(d, { equipment: null });
}

const isUntouched = (d: Draft): boolean => !d.equipment && !d.payment && !d.coffee;
type ResumeStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
/** Owns the in-memory draft and the guest-only resume record. */
export function createGuidedOrderStore(getStorage: () => ResumeStorage, now: () => number = Date.now) {
  let state: { owner: string | null; draft: Draft } = { owner: null, draft: createDraft() };
  let inputs: Inputs = { scope: "inactive", auth: { status: "unresolved" }, catalog: null };
  let hydrated = false;
  let exp: number | null = null;
  const listeners = new Set<() => void>();

  function storage<T>(access: (s: ResumeStorage) => T): T | null {
    try {
      return access(getStorage());
    } catch {
      return null; // Storage is a convenience; the journey continues in memory.
    }
  }
  function publish(next: typeof state) {
    if (next.owner === state.owner && next.draft === state.draft) return;
    state = next;
    listeners.forEach((listener) => listener());
  }
  function clear() {
    exp = null;
    storage((s) => s.removeItem(STORAGE_KEY));
  }
  function persist() {
    const { draft } = state;
    if (!hydrated || inputs.auth.status !== "guest" || isUntouched(draft)) return;
    const expires = exp ?? now() + TTL_MS;
    exp = expires;
    if (expires <= now()) storage((s) => s.removeItem(STORAGE_KEY));
    else storage((s) => s.setItem(STORAGE_KEY, encodeResume(draft, expires)));
  }
  function readResume(catalog: Catalog) {
    const raw = storage((s) => s.getItem(STORAGE_KEY));
    const restored = raw ? decodeResume(raw, catalog, now()) : null;
    if (raw && !restored) clear();
    return restored;
  }
  function hydrate(draft: Draft): Draft {
    if (hydrated || inputs.auth.status !== "guest" || !inputs.catalog) return draft;
    hydrated = true;
    const restored = readResume(inputs.catalog);
    if (!restored || !isUntouched(draft)) return draft;
    exp = restored.exp;
    return { ...restored.draft, contact: draft.contact, edited: draft.edited };
  }
  const isLive = () => inputs.scope === "active" && state.owner !== null && identityOf(inputs.auth) === state.owner;

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    sync(next: Inputs): void {
      inputs = next;
      if (next.scope !== "active") {
        hydrated = false;
        exp = null;
        return publish({ owner: null, draft: createDraft() });
      }
      const owner = identityOf(next.auth);
      if (!owner) return;
      const switched = state.owner !== null && state.owner !== owner;
      if (switched || next.auth.status === "authenticated") clear();
      const draft = hydrate(switched ? createDraft() : state.draft);
      publish({ owner, draft: applyProfile(revalidate(draft, next.catalog), next) });
      persist();
    },
    dispatch(action: Action): void {
      if (!isLive()) return;
      publish({ ...state, draft: reduce(state.draft, action) });
      persist();
    },
    complete(): void {
      if (!isLive()) return;
      clear();
      publish({ ...state, draft: createDraft() });
    },
  };
}
