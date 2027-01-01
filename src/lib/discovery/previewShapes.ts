import { LOCATION_TYPES, MACHINE_TYPES } from "@/lib/types";
import { categoryForType } from "@/lib/vendingTrader/categories";
import { conditionCopy } from "@/lib/vendingTrader/conditions";

/**
 * Public marketplace previews (Sprint 3).
 *
 * Anonymous visitors see a teaser of the existing marketplaces before they
 * register. These shapes are the ONLY data that reaches the browser for
 * them, so they are built field by field from an explicit column list:
 *
 *  - no prices, lead prices, asking prices, revenue, payouts or commissions
 *    (those are for registered or entitled users on the real pages);
 *  - no contact details, business or decision-maker names, addresses, zip
 *    codes, seller or operator identity, or internal IDs other than the
 *    listing id the detail page already uses;
 *  - no seller-written text (titles, descriptions, notes): display titles
 *    are composed from structured fields so a business name typed into a
 *    title can never leak;
 *  - location requests show the state only (their city plus a location type
 *    could identify the business).
 *
 * Pure module: the server loader (./previews.ts) selects exactly the
 * columns below and maps each row through these functions.
 */

type Row = Record<string, unknown>;

/** Columns read for each source. Nothing else is ever selected. */
export const PREVIEW_COLUMNS = {
  location: "id, location_type, machine_types_wanted, state, urgency, created_at",
  machine: "id, machine_make, machine_model, machine_type, condition, city, state, image_thumb_url, image_medium_url, photos, created_at",
  route: "id, num_machines, num_locations, machine_types, state, includes_equipment, includes_contracts, created_at",
  locator: "id, market_city, market_state, machine_type, locations_needed, locations_filled, created_at",
} as const;

export interface LocationPreview {
  id: string;
  title: string;
  state: string;
  machineTypes: string[];
  urgent: boolean;
  postedAt: string | null;
}

export interface MachinePreview {
  id: string;
  title: string;
  typeLabel: string | null;
  condition: string | null;
  place: string;
  imageUrl: string | null;
}

export interface SmartCoolerPreview {
  id: string;
  name: string;
  imageUrl: string | null;
  specs: string[];
}

export interface RoutePreview {
  id: string;
  title: string;
  locations: number | null;
  state: string;
  machineTypes: string[];
  includes: string[];
}

export interface LocatorOpportunityPreview {
  id: string;
  title: string;
  place: string;
  locationsOpen: number;
}

export interface PreviewGroup<T> {
  /** Real number of live records behind the preview (0 = none). */
  count: number;
  items: T[];
}

export interface MarketplacePreviews {
  locations: PreviewGroup<LocationPreview>;
  /** New, manufacturer and unclassified equipment. */
  machines: PreviewGroup<MachinePreview>;
  /** S4-02A Vending Trader: approved pre-owned machines. Never also in `machines`. */
  usedMachines: PreviewGroup<MachinePreview>;
  smartCoolers: PreviewGroup<SmartCoolerPreview>;
  routes: PreviewGroup<RoutePreview>;
  locatorOpportunities: PreviewGroup<LocatorOpportunityPreview>;
}

export function emptyPreviews(): MarketplacePreviews {
  const none = () => ({ count: 0, items: [] });
  return { locations: none(), machines: none(), usedMachines: none(), smartCoolers: none(), routes: none(), locatorOpportunities: none() };
}

// ─── field helpers ───────────────────────────────────────────────────

const MAX_TEXT = 60;
const UNKNOWN_PLACES = new Set(["", "unknown", "n/a", "na"]);

function text(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, MAX_TEXT) : null;
}

/** A US state code (two letters) or null. */
export function stateCode(v: unknown): string | null {
  const t = text(v)?.toUpperCase() ?? "";
  return /^[A-Z]{2}$/.test(t) ? t : null;
}

function place(city: unknown, state: unknown): string | null {
  const st = stateCode(state);
  if (!st) return null;
  const c = text(city);
  return c && !UNKNOWN_PLACES.has(c.toLowerCase()) ? `${c}, ${st}` : st;
}

function count(v: unknown): number | null {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}

const MACHINE_LABELS = new Map(MACHINE_TYPES.map((t) => [t.value as string, t.label]));
const LOCATION_LABELS = new Map(LOCATION_TYPES.map((t) => [t.value as string, t.label]));

/** Known machine-type labels only; free text is dropped. */
export function machineTypeLabels(v: unknown, max = 3): string[] {
  const list: unknown[] = Array.isArray(v) ? v : [v];
  const labels = list.map((t) => MACHINE_LABELS.get(String(t))).filter((l): l is string => !!l);
  return [...new Set(labels)].slice(0, max);
}

const CONDITION_LABELS: Record<string, string> = { new: "New", used: "Used", refurbished: "Refurbished" };

function conditionLabel(v: unknown): string | null {
  return CONDITION_LABELS[String(v)] ?? conditionCopy(v)?.label ?? null;
}

/**
 * Only images we host: a site path, or a Supabase Storage URL. Anything else
 * (an arbitrary external URL typed by a seller) is dropped, which also keeps
 * next/image from rejecting an unknown host.
 */
export function safeImageUrl(v: unknown): string | null {
  if (typeof v !== "string" || !v) return null;
  if (v.startsWith("/") && !v.startsWith("//")) return v;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && u.hostname.endsWith(".supabase.co") ? u.toString() : null;
  } catch {
    return null;
  }
}

function firstImage(row: Row): string | null {
  const photos = Array.isArray(row.photos) ? row.photos : [];
  for (const candidate of [row.image_medium_url, row.image_thumb_url, ...photos]) {
    const url = safeImageUrl(candidate);
    if (url) return url;
  }
  return null;
}

function isoOrNull(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// ─── row → preview ───────────────────────────────────────────────────

export function toLocationPreview(row: Row): LocationPreview | null {
  const state = stateCode(row.state);
  if (!state || typeof row.id !== "string") return null;
  const type = LOCATION_LABELS.get(String(row.location_type)) ?? "Business";
  return {
    id: row.id,
    title: `${type} location`,
    state,
    machineTypes: machineTypeLabels(row.machine_types_wanted),
    urgent: row.urgency === "asap" || row.urgency === "within_2_weeks",
    postedAt: isoOrNull(row.created_at),
  };
}

export function toMachinePreview(row: Row): MachinePreview | null {
  const where = place(row.city, row.state);
  if (!where || typeof row.id !== "string") return null;
  const typeLabel = machineTypeLabels(row.machine_type, 1)[0] ?? null;
  const makeModel = [text(row.machine_make), text(row.machine_model)].filter(Boolean).join(" ");
  return {
    id: row.id,
    title: makeModel || (typeLabel ? `${typeLabel} machine` : "Vending machine"),
    typeLabel,
    condition: conditionLabel(row.condition),
    place: where,
    imageUrl: firstImage(row),
  };
}

/** A Vending Trader preview: the same public fields, named by its marketplace category. */
export function toUsedMachinePreview(row: Row): MachinePreview | null {
  const p = toMachinePreview(row);
  if (!p) return null;
  const { label } = categoryForType(row.machine_type);
  const named = Boolean(text(row.machine_make) || text(row.machine_model));
  return { ...p, title: named ? p.title : label, typeLabel: label };
}

export function toRoutePreview(row: Row): RoutePreview | null {
  const state = stateCode(row.state);
  if (!state || typeof row.id !== "string") return null;
  const machines = count(row.num_machines);
  const includes = [row.includes_equipment === true && "Equipment", row.includes_contracts === true && "Location contracts"].filter(
    (s): s is string => typeof s === "string",
  );
  return {
    id: row.id,
    title: machines ? `${machines}-machine route` : "Established route",
    locations: count(row.num_locations),
    state,
    machineTypes: machineTypeLabels(row.machine_types),
    includes,
  };
}

export function toLocatorOpportunityPreview(row: Row): LocatorOpportunityPreview | null {
  const where = place(row.market_city, row.market_state);
  const open = (count(row.locations_needed) ?? 0) - (count(row.locations_filled) ?? 0);
  if (!where || open <= 0 || typeof row.id !== "string") return null;
  const typeLabel = machineTypeLabels(row.machine_type, 1)[0];
  return {
    id: row.id,
    title: typeLabel ? `Locations needed for ${typeLabel.toLowerCase()} machines` : "Locations needed for vending machines",
    place: where,
    locationsOpen: open,
  };
}

/** Smart coolers come from the public catalog (/smart-coolers); prices stay there. */
export function toSmartCoolerPreview(m: { id: string; name: string; imageUrl: string | null; bottles?: string; shelves?: string }): SmartCoolerPreview {
  return {
    id: m.id,
    name: text(m.name) ?? "Smart cooler",
    imageUrl: safeImageUrl(m.imageUrl),
    specs: [text(m.bottles), text(m.shelves)].filter((s): s is string => !!s),
  };
}

/** Map rows, drop the ones that can't be shown, keep the first `limit`. */
export function mapPreviews<T>(rows: Row[] | null | undefined, fn: (r: Row) => T | null, limit: number): T[] {
  const out: T[] = [];
  for (const r of rows ?? []) {
    const p = fn(r);
    if (p) out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}
